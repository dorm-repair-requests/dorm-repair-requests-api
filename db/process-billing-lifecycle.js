const db = require("../src/config/db");
const { processBillingLifecycle } = require("../src/services/subscriptionLifecycle");

async function run() {
  try {
    const result = await processBillingLifecycle();
    console.info("Subscription lifecycle processing complete:", result);
  } catch (error) {
    console.error("Subscription lifecycle processing failed:", error);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

if (require.main === module) {
  run().catch((error) => {
    console.error("Could not close the database connection:", error);
    process.exitCode = 1;
  });
}
