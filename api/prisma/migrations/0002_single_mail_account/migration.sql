CREATE OR REPLACE FUNCTION pick_mail_account(p_purpose mail_purpose, p_recipients integer DEFAULT 1)
RETURNS smallint LANGUAGE sql STABLE AS $$
    SELECT a.ma_id
      FROM mail_accounts a
      LEFT JOIN LATERAL (SELECT count(*) AS n FROM email_outbox o
                          WHERE o.eo_mail_account_id = a.ma_id AND o.eo_status = 'sent'
                            AND o.eo_sent_at > now() - interval '24 hours') s ON true
     WHERE a.ma_enabled
       AND (a.ma_exhausted_until IS NULL OR a.ma_exhausted_until < now())
       AND s.n + p_recipients <= CASE WHEN p_purpose = 'security'
                                      THEN a.ma_daily_limit
                                      ELSE a.ma_daily_limit * 7 / 10 END
     ORDER BY s.n ASC, a.ma_id
     LIMIT 1
$$;