function messageRecipientIds(sender, request, managerIds = []) {
  const recipients = sender.role === "student"
    ? [...managerIds, request.technician_id]
    : [request.student_id];

  return [...new Set(recipients
    .filter((id) => id !== null && id !== undefined)
    .map(Number))]
    .filter((id) => id !== Number(sender.id));
}

module.exports = { messageRecipientIds };
