# Set up the expense tool

You need the Google Sheet, this repository and a Vercel account. It takes about 15 minutes, once.

## 1. Put the script in the Google Sheet

1. Open the Google Sheet on a computer. (For a new company, start with a blank Sheet. The script makes every tab.)
2. Open **Extensions > Apps Script**. Delete what is there and paste the whole of [`apps-script/AtoZ.gs`](../apps-script/AtoZ.gs). Save.
3. At the top choose the function **firstRun** and press **Run**. Google asks for permission: allow it. Google shows "not verified" because this is your own private script; choose **Advanced > Go to project**.
4. Open **Execution log** and copy the line `SHEET_API_KEY`. Treat it like a password.
5. Press **Deploy > New deployment > Web app**. Set **Execute as: Me** and **Who has access: Anyone**. Press **Deploy** and copy the **Web app URL**.

"Anyone" only means that the app may knock. Every request without the key is refused.

### Shorter way: no key to copy

Whoever sets up Vercel makes the key first, and puts only its fingerprint in the script. A fingerprint cannot be turned back into the key.

1. Make a long random key and save it in Vercel as `SHEET_API_KEY`.
2. Write its SHA-256 (hex, small letters) in `KEY_FINGERPRINT` near the top of the script, then paste the script.
3. If the Sheet already has all its tabs, skip steps 3 and 4 above and go straight to **Deploy**.

## 2. Add your people

Open the tab **USERS**. On the next empty row type a **name** and a **4-digit PIN**. That is all: the name appears in the list on the login screen and the person can log in at once.

| Column | What to write |
|---|---|
| Name | Must be different for each person, for example "Ramesh KLB" |
| PIN | 4 digits. Use 6 for approvers |
| Role | Leave it for an operator. `APPROVER` can also approve and pay |
| Branch | Can stay empty. Then the branch of the LR is used |
| Active | Change it to `NO` when someone leaves. They are locked out at once |

Anyone who has the link can see the names in the list, but nothing else. After 5 wrong PINs that name is locked for 10 minutes. Changing the PIN unlocks it.

## 3. Put the app on Vercel

Import this repository in Vercel (framework: **Other**) and add three environment variables:

| Name | Value |
|---|---|
| `SHEET_API_URL` | The Web app URL from step 1 |
| `SHEET_API_KEY` | The key from step 1 |
| `SESSION_SECRET` | Any long random text, 32 characters or more |

Deploy, open the link on a phone, log in, and choose **Add to Home screen**.

## 4. Optional: evening report by email

Write an email address in **LISTS**, cell N2. In Apps Script run **startDailyReport** once. The report comes between 7 and 8 pm.

# The tabs

| Tab | Use |
|---|---|
| DASHBOARD | What needs action today |
| EXPENSES | Every entry, written by the app |
| LR SUMMARY | One row per LR: spent, must be billed, bill number, still to recover |
| BILL SUMMARY | One row per bill, with all its LRs |
| CUSTOMER SUMMARY | One row per customer |
| TO BILL | Open before making a bill: extras that are not on any bill |
| NOT BILLED | LRs without a bill, and where the goods are |
| CHECKS | Problems found automatically |
| GR REGISTER | **You paste here:** the office GR register, with headings in row 1 |
| EXTRA BILLS | **You fill:** a bill raised later for a missed expense |
| USERS, LISTS | **You fill:** people, expense types, reasons, limits, branches |
| LR LINKS, LOG | Written by the app |

The first group updates by itself. If someone breaks a formula, run **setup** in Apps Script. It puts the formulas back and does not delete entries.

## Changing expense types

Everything is in **LISTS**: names in English and Hindi, reasons, the amount above which the app warns, whether the customer normally pays, whether a photo is needed. A type with Active `NO` disappears from the app. No new deployment is needed.

## After a code change

Run `npm run build`, paste `apps-script/AtoZ.gs` again, then **Deploy > Manage deployments > Edit > New version**. The URL stays the same.
