import { useState, useEffect } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const productRes = await admin.graphql(`
    query {
      products(first: 50) {
        nodes {
          id
          title
          priceRange {
            minVariantPrice {
              amount
            }
          }
          featuredMedia {
            preview {
              image {
                url
              }
            }
          }
        }
      }
    }
  `);

  const productJson = await productRes.json();
  const products = productJson.data.products.nodes;

  const metaRes = await admin.graphql(`
    query {
      shop {
        metafield(namespace: "custom", key: "excluded_products") {
          value
        }
      }
    }
  `);

  const metaJson = await metaRes.json();

  let excludedProducts = [];
  const rawValue = metaJson?.data?.shop?.metafield?.value;

  if (rawValue) {
    try {
      excludedProducts = JSON.parse(rawValue);
    } catch (e) {
      excludedProducts = [];
    }
  }
  const checkCustomerMetafield = await admin.graphql(`
    query {
      metafieldDefinitions(first: 20, ownerType: CUSTOMER) {
        nodes {
          id
          namespace
          key
        }
      }
    }
  `);

  const customerData = await checkCustomerMetafield.json();

  const existingCustomerMetafield =
    customerData.data.metafieldDefinitions.nodes.find(
      (def) => def.namespace === "custom" && def.key === "customer_rewards",
    );

  if (!existingCustomerMetafield) {
    await admin.graphql(`
      mutation {
        metafieldDefinitionCreate(
          definition: {
            name: "Customer Rewards"
            namespace: "custom"
            key: "customer_rewards"
            type: "single_line_text_field"
            ownerType: CUSTOMER
          }
        ) {
          createdDefinition {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `);
  }

  return {
    products,
    excludedProducts,
  };
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);

  const formData = await request.formData();
  const products = formData.get("products");

  const shopRes = await admin.graphql(`
    query {
      shop {
        id
      }
    }
  `);

  const shopJson = await shopRes.json();
  const shopId = shopJson.data.shop.id;

  await admin.graphql(
    `#graphql
    mutation MetafieldsSet($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        userErrors {
          message
        }
      }
    }`,
    {
      variables: {
        metafields: [
          {
            namespace: "custom",
            key: "excluded_products",
            type: "json",
            value: products,
            ownerId: shopId,
          },
        ],
      },
    },
  );

  return null;
};

export default function Index() {
  const fetcher = useFetcher();
  const shopify = useAppBridge();

  const { products, excludedProducts } = useLoaderData();

  const [search, setSearch] = useState("");
  const [aTab, setaTab] = useState("add");

  const [selectedProducts, setSelectedProducts] = useState([]);
  const [tempSelected, setTempSelected] = useState([]);

  useEffect(() => {
    if (excludedProducts) {
      setSelectedProducts(excludedProducts);
    }
  }, [excludedProducts]);

  const toggleTempProduct = (product) => {
    setTempSelected((prev) => {
      const exists = prev.find((p) => p.id === product.id);
      if (exists) {
        return prev.filter((p) => p.id !== product.id);
      }
      return [...prev, product];
    });
  };

  const removeProduct = (id) => {
    const updated = selectedProducts.filter((p) => p.id !== id);
    setSelectedProducts(updated);

    fetcher.submit(
      {
        products: JSON.stringify(updated),
      },
      { method: "post" },
    );

    shopify.toast.show("Product removed");
  };

  const handleSave = () => {
    const merged = [...selectedProducts, ...tempSelected];
    const unique = Array.from(
      new Map(merged.map((item) => [item.id, item])).values(),
    );

    const cleanProducts = unique.map((p) => ({
      id: p.id,
      title: p.title,
      image: p.featuredMedia?.preview?.image?.url || null,
    }));

    setSelectedProducts(cleanProducts);
    setTempSelected([]);

    fetcher.submit(
      {
        products: JSON.stringify(cleanProducts),
      },
      { method: "post" },
    );

    shopify.toast.show("Products saved");
  };

  const handleCancel = () => {
    setTempSelected([]);
  };

  return (
    <s-page heading="Excluded Products">
      <s-section>
        <s-paragraph>
          Mark special products to block discounts. Coupons will not apply if
          these products are present in the cart.
        </s-paragraph>

        <s-button commandFor="product-modal" variant="primary">
          Excluded Products
        </s-button>

        <s-modal id="product-modal" heading="Select Product">
          <s-box padding="base">
            <s-inline gap="small" padding="base">
              <s-button
                variant={aTab === "add" ? "primary" : "secondary"}
                onClick={() => setaTab("add")}
              >
                Add Product
              </s-button>

              <s-button
                variant={aTab === "added" ? "primary" : "secondary"}
                onClick={() => setaTab("added")}
              >
                Added Products ({selectedProducts.length})
                <br />
              </s-button>
              <br />
            </s-inline>
            <br />
            <s-text-field
              placeholder="Search products..."
              value={search}
              onInput={(e) => setSearch(e.target.value)}
            />
            {aTab === "add" && (
              <s-stack
                direction="block"
                gap="small"
                style={{
                  maxHeight: "300px",
                  overflowY: "auto",
                  marginTop: "12px",
                }}
              >
                {products
                  ?.filter((product) => {
                    const notAdded = !selectedProducts.some(
                      (p) => p.id === product.id,
                    );

                    const matches = product.title
                      .toLowerCase()
                      .includes(search.toLowerCase());

                    return notAdded && matches;
                  })
                  .map((product) => {
                    const image =
                      product.featuredMedia?.preview?.image?.url ||
                      "https://via.placeholder.com/40";

                    const price = product.priceRange.minVariantPrice.amount;

                    const isChecked = tempSelected.some(
                      (p) => p.id === product.id,
                    );

                    return (
                      <s-box key={product.id} border="base" padding="small">
                        <s-grid
                          gridTemplateColumns="auto auto 1fr auto"
                          alignItems="center"
                          gap="small"
                        >
                          <s-checkbox
                            checked={isChecked}
                            onChange={() => toggleTempProduct(product)}
                          />

                          <img
                            src={image}
                            width="40"
                            height="40"
                            style={{ borderRadius: "6px" }}
                          />

                          <span>{product.title}</span>

                          <div style={{ fontWeight: "600" }}>
                            ${price / 100}
                          </div>
                        </s-grid>
                      </s-box>
                    );
                  })}
              </s-stack>
            )}

            {aTab === "added" && (
              <s-stack
                direction="block"
                gap="small"
                style={{
                  maxHeight: "300px",
                  overflowY: "auto",
                  marginTop: "12px",
                }}
              >
                {selectedProducts.length === 0 && (
                  <s-box>No products added.</s-box>
                )}

                {selectedProducts.map((product) => {
                  const image =
                    product.image || "https://via.placeholder.com/40";

                  return (
                    <s-box key={product.id} border="base" padding="small">
                      <s-grid
                        gridTemplateColumns="auto 1fr auto"
                        alignItems="center"
                        gap="small"
                      >
                        <img src={image} width="40" height="40" />

                        <span>{product.title}</span>

                        <s-button
                          tone="critical"
                          variant="secondary"
                          onClick={() => removeProduct(product.id)}
                        >
                          Remove
                        </s-button>
                      </s-grid>
                    </s-box>
                  );
                })}
              </s-stack>
            )}
          </s-box>

          <s-button slot="secondary-actions" onClick={handleCancel}>
            Cancel
          </s-button>

          <s-button
            slot="primary-action"
            variant="primary"
            onClick={handleSave}
            disabled={tempSelected.length === 0}
          >
            Save
          </s-button>
        </s-modal>
      </s-section>
    </s-page>
  );
}

export const headers = (headersArgs) => {
  return boundary.headers(headersArgs);
};
