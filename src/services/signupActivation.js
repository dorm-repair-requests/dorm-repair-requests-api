function formatSqlDate(date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

async function activatePendingTrial(connection, dormId) {
  const [rows] = await connection.execute(
    `SELECT subscriptions.id, plans.trial_days
     FROM subscriptions
     JOIN plans ON plans.id = subscriptions.plan_id
     WHERE subscriptions.dorm_id = ?
       AND subscriptions.state = 'pending_payment'
     ORDER BY subscriptions.created_at DESC, subscriptions.id DESC
     LIMIT 1 FOR UPDATE`,
    [dormId]
  );
  const subscription = rows[0];
  const trialDays = Number(subscription?.trial_days || 0);
  if (!subscription || trialDays <= 0) {
    return null;
  }

  const [nowRows] = await connection.execute("SELECT UTC_TIMESTAMP() AS starts_at");
  const startsAt = new Date(nowRows[0].starts_at);
  const endsAt = new Date(startsAt);
  endsAt.setUTCDate(endsAt.getUTCDate() + trialDays);
  const [result] = await connection.execute(
    `UPDATE subscriptions
     SET state = 'trial', starts_at = ?, ends_at = ?
     WHERE id = ? AND state = 'pending_payment'`,
    [formatSqlDate(startsAt), formatSqlDate(endsAt), subscription.id]
  );
  if (result.affectedRows !== 1) {
    throw new Error("The pending free trial could not be activated.");
  }
  return { trialDays };
}

module.exports = { activatePendingTrial };
