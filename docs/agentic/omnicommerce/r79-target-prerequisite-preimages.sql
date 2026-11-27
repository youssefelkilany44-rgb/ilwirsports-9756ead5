-- R79 rollback-only target pin check. Run only after exact three prerequisites inside an uncommitted rehearsal transaction.
-- No writes. R45 original review-only candidate remains unchanged.
DO $preimages$ DECLARE x record; p record; BEGIN
 FOR x IN SELECT * FROM (VALUES
  ('admin_activate_store_duitnow_qr','7c9f44835f61854099c6da11f1476eaa',true),
  ('admin_confirm_product_payment_rails_v1','cefabc2a056d093dfd37bb505457af2d',true),
  ('admin_product_rail_snapshot_v1','3f68eb59c92c17029498cd6a2d6e36c4',true),
  ('admin_remove_store_duitnow_qr','a0fe4795c3f93c1dac704cb65934ba68',true),
  ('admin_set_product_payment_rails_atomic','565ab1b639d7384ca799fb49b1a131af',true),
  ('admin_update_domain_rule','9ecd05c9464b0fb869c99190d3829c41',true),
  ('admin_update_payment_rail','6ebeaeb279c2814326a9005d79340165',true),
  ('admin_update_whatsapp_duitnow','4536f90353d75354d1c7db44a878e6d9',true),
  ('confirm_store_product_mutation','d05aee376e483bce374363beadf88404',true),
  ('confirm_store_variant_packages','527dbc4b0079057f547bf786911e8592',true),
  ('confirm_store_variant_set','7cbdb03cdae0181b20acf99ff12c914b',true),
  ('get_public_payment_methods','a19656c541ba002b5870b6be871a5892',true),
  ('guard_paid_product_rails','f34f81dc3291780f238f5cfe8508cb5b',true),
  ('guard_paid_variant_rails','2c507e3bad4381acb02a97c0d71d32c5',true),
  ('guard_product_rail_authority_v1','73598c2f42e25e23b0d02f7f28f95b1b',false),
  ('hitpay_admin_set_mode','0fac440a5fdb2793419013e89069baad',true),
  ('hitpay_admin_set_secret','36e807be06f1d7752019c1089ea4103c',true),
  ('hitpay_config_revision_v1','ab79b6cb19d4069028b05dad325623e7',true),
  ('hitpay_confirm_config_v1','8bee0a9f6badc69f49d761116f94cd71',true),
  ('mcp_confirm_merch_kit_prices','c1e540b4ee1a7c995a7696ac2f267318',true),
  ('publish_product_atomic','fd42fb1414333c2b55485d5b8b91b57e',true),
  ('rollback_store_version','385202ca636ed33a6f2afb4bb486eb81',true),
  ('sync_public_payment_methods','48d651935c95b07fd2332cd2c4dc5315',true)
 ) v(name,body_md5,secdef) LOOP
 IF (SELECT count(*) FROM pg_proc f WHERE f.pronamespace='public'::regnamespace AND f.proname=x.name)<>1 THEN RAISE EXCEPTION 'PAYMENT_FUNCTION_OVERLOAD_DRIFT %',x.name; END IF;
 SELECT f.prosrc,f.prosecdef,f.proowner INTO STRICT p FROM pg_proc f WHERE f.pronamespace='public'::regnamespace AND f.proname=x.name;
 IF md5(p.prosrc)<>x.body_md5 OR p.prosecdef IS DISTINCT FROM x.secdef OR pg_get_userbyid(p.proowner)<>current_user THEN RAISE EXCEPTION 'PAYMENT_FUNCTION_PREIMAGE_OR_OWNER_DRIFT %',x.name; END IF;
 END LOOP;
END $preimages$;
