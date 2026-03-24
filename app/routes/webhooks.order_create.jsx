// import { authenticate } from "../shopify.server";
// import db from "../db.server";

// export const action = async ({ request }) => {
//   const { shop, session, topic,payload } = await authenticate.webhook(request);

//   console.log(`Received ${topic} webhook for ${shop}`);

//   // Webhook requests can trigger multiple times and after an app has already been uninstalled.
//   // If this webhook already ran, the session may have been deleted previously.
//   if (session) {
//     await db.session.deleteMany({ where: { shop } });
//   }

//   return new Response();
// };

import { authenticate } from "../shopify.server";

export const action = async ({ request }) => {
  const { shop, topic, payload, admin } = await authenticate.webhook(request);
  console.log("-------ORDER CREATED-------");
  console.log(`Received ${topic} webhook for ${shop}`);
  const subtotal = payload.subtotal_price;
  const rewards = subtotal * 2;
  let id = payload.customer.id;
  id = `gid://shopify/Customer/${id}`;
  console.log("Total Amount:", subtotal);
  console.log("Granted Reward:", rewards);

  const points = await admin.graphql(
    `#graphql
    query GetShopStatus {
  shop {
    metafield(namespace: "custom", key: "status") {
      value
    }
  }
}`,
  );
  let point = await points.json();
  point = point?.data?.shop?.metafield?.value;
  console.log("Reward already redeem", point);

  const customer = await admin.graphql(
    `#graphql
  query GetCustomerWithRewards($id: ID!) {
    customer(id: $id) {
      id
      tags
      metafield(namespace: "custom", key: "customer_rewards") {
        value
        type
      }
    }
  }`,
    {
      variables: {
        id: id,
      },
    },
  );
  const res = await customer.json();
  const oldReward = res?.data?.customer?.metafield?.value || 0;
  let tag = res?.data?.customer?.tags?.[0] || "";
  tag = tag.toLowerCase().replace(/\s+/g, "").trim();
  console.log("Old Reward:", oldReward);
  const newReward = Number(oldReward) + Number(rewards) - Number(point);
  console.log(
    "The new reward after subracting the redeem points and the new earned point",
    newReward,
  );
  if (tag === "vip") {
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
              key: "customer_rewards",
              type: "single_line_text_field",
              value: String(Math.round(newReward)),
              ownerId: id,
            },
          ],
        },
      },
    );
  }
  return new Response();
};
