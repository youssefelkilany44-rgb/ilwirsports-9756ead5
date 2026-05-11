-- Enable realtime for session_access_requests so hosts see new requests instantly
ALTER TABLE public.session_access_requests REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.session_access_requests;