-- Fix: the letter map in norm_ar was one character off (ة became ي instead of ه).
-- أ إ آ ٱ → ا · ى → ي · ة → ه · ؤ → و · ئ → ي
create or replace function public.norm_ar(t text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    regexp_replace(
      regexp_replace(
        translate(lower(coalesce(t, '')), 'أإآٱىةؤئ', 'اااايهوي'),
        '[ًٌٍَُِّْـ]', '', 'g'),
      '(^|\s)ال', '\1', 'g'),
    '[^a-z0-9\u0621-\u064a]+', ' ', 'g'))
$$;
-- re-normalise existing majors and drop the two left behind by the security test
delete from public.majors m where m.created_by is null and not exists (select 1 from public.profiles p where p.major_id = m.id);
update public.majors set norm = public.norm_ar(name);
