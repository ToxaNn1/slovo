-- The studio is off in production (#2729): its sign-in limit kept raw IP addresses with no end, which the privacy policy does not allow. Drop them all.
DELETE FROM "studio_sign_in_failures";
