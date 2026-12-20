BEGIN;
CREATE TABLE IF NOT EXISTS public.ff51_daily (
 device_id uuid PRIMARY KEY REFERENCES public.ff18_push_devices(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL, enabled boolean NOT NULL, minute_of_day integer NOT NULL CHECK(minute_of_day BETWEEN 0 AND 1439),
 zone_name text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(), last_day date
);
ALTER TABLE public.ff51_daily ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ff51_daily FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ff51_settings(p_device uuid,p_enabled boolean DEFAULT NULL,p_minute integer DEFAULT NULL,p_zone text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid();
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM public.ff18_push_devices WHERE id=p_device AND owner_id=u) THEN RAISE EXCEPTION 'Dispositivo no vinculado'; END IF;
 IF p_enabled IS NOT NULL THEN
  IF p_minute IS NULL OR p_minute NOT BETWEEN 0 AND 1439 OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name=p_zone) THEN RAISE EXCEPTION 'Hora o zona no válida'; END IF;
  INSERT INTO public.ff51_daily AS r(device_id,owner_id,enabled,minute_of_day,zone_name)
  VALUES(p_device,u,p_enabled,p_minute,p_zone)
  ON CONFLICT(device_id) DO UPDATE SET owner_id=u,enabled=p_enabled,minute_of_day=p_minute,zone_name=p_zone,changed_at=now(),last_day=CASE WHEN r.owner_id=u THEN r.last_day END;
 END IF;
 RETURN COALESCE((SELECT jsonb_build_object('enabled',enabled,'minute',minute_of_day,'zone',zone_name) FROM public.ff51_daily WHERE device_id=p_device AND owner_id=u),jsonb_build_object('enabled',false,'minute',630));
END;$$;
REVOKE ALL ON FUNCTION public.ff51_settings(uuid,boolean,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ff51_settings(uuid,boolean,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.ff51_claim()
RETURNS TABLE(device_id uuid,endpoint text,p256dh text,auth_key text,day_key text)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 WITH due AS (
 SELECT r.device_id,t.local_day FROM public.ff51_daily r
 JOIN public.ff18_push_devices d ON d.id=r.device_id AND d.owner_id=r.owner_id
 CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE r.zone_name)::date AS local_day) t
 CROSS JOIN LATERAL (SELECT (t.local_day + make_interval(mins=>r.minute_of_day)) AT TIME ZONE r.zone_name AS due_at) s
 WHERE r.enabled AND (r.last_day IS NULL OR r.last_day<t.local_day)
 AND s.due_at>=date_trunc('minute',r.changed_at) AND s.due_at BETWEEN now()-interval '15 minutes' AND now()
 ORDER BY s.due_at LIMIT 40 FOR UPDATE OF r SKIP LOCKED
 ), picked AS (
 UPDATE public.ff51_daily r SET last_day=q.local_day FROM due q WHERE r.device_id=q.device_id RETURNING r.*
 )
 SELECT d.id,d.endpoint,d.p256dh,d.auth_key,to_char(p.last_day,'YYYY-MM-DD') FROM picked p JOIN public.ff18_push_devices d ON d.id=p.device_id AND d.owner_id=p.owner_id;
$$;
REVOKE ALL ON FUNCTION public.ff51_claim() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ff51_claim() TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
