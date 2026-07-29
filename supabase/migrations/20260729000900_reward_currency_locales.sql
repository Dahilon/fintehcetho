alter table public.reward_policies
  add column currency_locale text;

update public.reward_policies
set currency_locale = case country_code
  when 'DZ' then 'fr-DZ'
  when 'CD' then 'fr-CD'
  when 'DJ' then 'fr-DJ'
  when 'ET' then 'am-ET'
  when 'MR' then 'fr-MR'
  when 'MZ' then 'pt-MZ'
  when 'SD' then 'ar-SD'
  when 'TN' then 'fr-TN'
  when 'ZZ' then 'en-US'
  else 'en-' || country_code
end;

alter table public.reward_policies
  alter column currency_locale set not null,
  add constraint reward_policies_currency_locale_check
    check (currency_locale ~ '^[a-z]{2,3}-[A-Z]{2}$');
