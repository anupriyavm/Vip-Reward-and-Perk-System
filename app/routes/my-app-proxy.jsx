import { authenticate } from "../shopify.server";

export const action = async ({ request }) => {
  const { admin } = await authenticate.public.appProxy(request);

  const body = await request.json();
  const points = parseInt(body.points);

  const response = await admin.graphql(`
    query {
      shop {
        excludedProducts: metafield(namespace: "custom", key: "excluded_products") {
          jsonValue
        }
      }
    }
  `);

  const data = await response.json();
  const excludedProducts = data.data.shop.excludedProducts?.jsonValue || [];
  const productsRes = await admin.graphql(`
    query {
      products(first: 100) {
        nodes {
          id
        }
      }
    }
  `);

  const productsData = await productsRes.json();
  const allProducts = productsData.data.products.nodes;

  const excludedIds = excludedProducts.map((p) => p.id);
  const allowedProductIds = allProducts
    .filter((p) => !excludedIds.includes(p.id))
    .map((p) => p.id);

  const code = "VIP" + Math.floor(Math.random() * 1000000);
  const shopRes = await admin.graphql(`
    query {
      shop {
        id
      }
    }
  `);

  const shopJson = await shopRes.json();
  const shopId = shopJson.data.shop.id;

  await admin.graphql(`
    mutation {
      discountCodeBasicCreate(
        basicCodeDiscount: {
          title: "${code}",
          code: "${code}",
          startsAt: "${new Date().toISOString()}",
          customerSelection: { all: true },
          customerGets: {
            value: {
              discountAmount: {
                amount: "${points}",
                appliesOnEachItem: false
              }
            },
            items: {
              products: {
                productsToAdd: ${JSON.stringify(allowedProductIds)}
              }
            }
          },
          appliesOncePerCustomer: true
        }
      ) {
        userErrors {
          message
        }
      }
    }
  `);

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
            key: "status",
            type: "single_line_text_field",
            value: String(Math.round(points)),
            ownerId: shopId,
          },
        ],
      },
    },
  );

  return {
    success: true,
    code: code,
  };
};
