<?php
/*
  SGPS — who can message whom (Data Privacy Act of 2012, RA 10173)

  Residents and providers can start a conversation only with:
    1. the HOA Office (admin accounts)
    2. approved service providers   (already public in Find Services)
    3. owners of approved businesses (already public in Internal Businesses)
    4. anyone they already have a conversation or service request with

  So a resident cannot browse or message every other resident.
  The HOA admin can message any active account, since the HOA already
  keeps every resident's record.

  Both api/get_message_recipients.php (the list) and api/send_message.php
  (the check) use these functions, so the rule cannot be bypassed from
  the browser.
*/

/* Everyone the user may start a message with, one row per person:
   id, full_name, grp (hoa | recent | provider | business | resident), detail */
function sgpsMessageRecipients(mysqli $conn, int $userId, bool $isAdmin): array {
  $sql = "
    SELECT
      u.id,
      u.full_name,
      u.role,
      (SELECT sp.title FROM service_profiles sp
        WHERE sp.user_id = u.id AND sp.verification_status = 'approved'
        ORDER BY sp.id LIMIT 1) AS service_title,
      (SELECT b.business_name FROM businesses b
        WHERE b.owner_user_id = u.id AND b.status = 'approved'
        ORDER BY b.id LIMIT 1) AS business_name,
      (
        EXISTS(SELECT 1 FROM messages m
               WHERE (m.sender_id = u.id AND m.receiver_id = ?)
                  OR (m.sender_id = ? AND m.receiver_id = u.id))
        OR EXISTS(SELECT 1 FROM service_requests r
               WHERE (r.requester_id = u.id AND r.provider_id = ?)
                  OR (r.requester_id = ? AND r.provider_id = u.id))
      ) AS has_contact
    FROM users u
    WHERE u.status = 'active' AND u.id <> ?
    ORDER BY u.full_name ASC
  ";
  $stmt = $conn->prepare($sql);
  $stmt->bind_param('iiiii', $userId, $userId, $userId, $userId, $userId);
  $stmt->execute();
  $result = $stmt->get_result();

  $people = [];
  while($row = $result->fetch_assoc()){
    $isHoa      = $row['role'] === 'admin';
    $isProvider = !empty($row['service_title']);
    $isBusiness = !empty($row['business_name']);
    $hasContact = (int)$row['has_contact'] === 1;

    if(!$isAdmin && !$isHoa && !$isProvider && !$isBusiness && !$hasContact){
      continue; /* private resident with no existing contact */
    }

    if($isHoa)          $grp = 'hoa';
    elseif($hasContact) $grp = 'recent';
    elseif($isProvider) $grp = 'provider';
    elseif($isBusiness) $grp = 'business';
    else                $grp = 'resident';

    if($isHoa)          $detail = 'HOA Office';
    elseif($isProvider) $detail = $row['service_title'];
    elseif($isBusiness) $detail = $row['business_name'];
    else                $detail = 'Resident';

    $people[] = [
      'id'        => (int)$row['id'],
      'full_name' => $row['full_name'],
      'grp'       => $grp,
      'detail'    => $detail
    ];
  }
  $stmt->close();
  return $people;
}

/* True if $senderId may send a message to $receiverId. */
function sgpsCanMessage(mysqli $conn, int $senderId, int $receiverId, bool $isAdmin): bool {
  if($isAdmin) return true;
  foreach(sgpsMessageRecipients($conn, $senderId, false) as $person){
    if($person['id'] === $receiverId) return true;
  }
  return false;
}
