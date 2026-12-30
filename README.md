# Ascend 60

A 63-day level-up game. Static site on GitHub Pages, data in Supabase, reminders by Web Push.
Your goals, bosses, budget and debts live in a separate private data file. **Never upload that file here.**

## Set up

### 1. Supabase
The `ascend60` project already has its database, reminder function and schedule. Two things are left in the dashboard:
1. **Authentication, Users**: add a user with your email and a password, and tick auto-confirm.
2. **Authentication, Sign In / Providers**: turn off **Allow new users to sign up**.

To rebuild from scratch in another project, run `supabase/setup.sql`, deploy `supabase/functions/remind/index.ts` as a function named `remind` with **Verify JWT** off, and update `config.js`.

### 2. GitHub
1. Create a public repo called `ascend60` and upload everything in this folder.
2. **Settings, Pages**: deploy from branch `main`, folder `/ (root)`. The site appears at `https://YOUR-NAME.github.io/ascend60/` after a minute or two.

### 3. PC
Open the site, sign in, and load the private data file. It syncs to your other devices, so you only do this once.

### 4. iPhone
1. Open the site in Safari, tap **Share**, then **Add to Home Screen**.
2. Open Ascend 60 from the Home Screen and sign in.
3. Go to **Status**, tap **Turn on reminders**, and allow notifications. A test arrives within seconds.

## Rules
- Ten daily goals, worth 0.1 of a level each. Partly finished goals earn part of it.
- Tahajjud adds 0.2. Each weekly bonus adds 0.2.
- Finish a day under 0.5 and the next day has a penalty quest. Skip it and you lose 0.5 of a level.
- Uber passes for a day when you earn $60 that day or are on pace for the week. You can log earnings against any day of the current week.
- Reminders and the daily plan work around office hours. Mark a day off on the Today page if you have leave.
- On gym days, choose Gym first or Work first in the daily plan. Reminders follow it. Set your usual order in Status.
- Weekly counts (such as applications) are logged on Today and count towards the gate.
- You can edit a day for 48 hours, then it locks.
- Beating the visa boss clears the daily visa hour. Beating a project boss clears its weekly target.
- Takeaway over the weekly limit fails clean food until the next week starts.

## Money
- Each account has a balance. Expenses, bills and debt repayments lower it, income raises it, transfers move it.
- Setting a balance corrects an account. Entries added after that change it.

## Power BI
Query the views `v_days` and `v_transactions`.

## Changing the code
`engine.js` holds every rule and is shared by the app and the reminder function. After editing it, rebuild the function and redeploy:

    npx esbuild supabase/functions/remind/source.ts --bundle --format=esm --target=es2022 --charset=utf8 --outfile=supabase/functions/remind/index.ts

Tests: `CONFIG=path/to/private-data.json npm test`
