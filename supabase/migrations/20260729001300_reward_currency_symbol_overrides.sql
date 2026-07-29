alter table public.reward_policies
  add column currency_symbol text;

update public.reward_policies
set currency_symbol = 'ZiG'
where country_code = 'ZW';

alter table public.reward_policies
  add constraint reward_policies_currency_symbol_check
  check (
    currency_symbol is null
    or (
      length(trim(currency_symbol)) between 1 and 12
      and currency_symbol = trim(currency_symbol)
    )
  );
