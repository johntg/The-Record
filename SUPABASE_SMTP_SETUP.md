# Supabase email setup (Resend)

The Record signs people in with a 6-digit code sent by email. Supabase creates the code and sends it through [Resend](https://resend.com) over SMTP. If email isn't working, nobody new can sign in.

Supabase's built-in email service isn't suitable: it sends only 2 emails per hour, and only to members of the Supabase project's team.

## Projects to configure

Production and staging are separate Supabase projects, each with its own SMTP settings. Changing one doesn't affect the other.

| Environment | Project ID             | SMTP settings                                                                    |
| ----------- | ---------------------- | -------------------------------------------------------------------------------- |
| Production  | `rcelzqrloxykyqnyosxc` | [Open](https://supabase.com/dashboard/project/rcelzqrloxykyqnyosxc/auth/smtp) |
| Staging     | `lpknsbiwoqcvqthkbsrr` | [Open](https://supabase.com/dashboard/project/lpknsbiwoqcvqthkbsrr/auth/smtp) |

Training mode needs no setup of its own. It uses the same Supabase project, and so the same email settings, as the site it's running on.

## Before you start

You need:

- access to the Resend account
- permission to change authentication settings in the Supabase project

## Step 1: Check the sending domain in Resend

1. Open [Domains](https://resend.com/domains).
2. Check that the domain you send from is marked **Verified**. If it isn't, add the DNS records Resend shows, then wait for it to verify.

The sender address in Step 3 must be on this domain.

## Step 2: Create an API key

1. Open [API Keys](https://resend.com/api-keys) and create a key.
2. Name it after the environment, such as "The Record staging".
3. Choose **Sending access**, which is all it needs.
4. Copy the key. It starts with `re_`, and Resend shows it only once.

Use a different key for each environment, so you can replace one without breaking the other.

## Step 3: Enter the settings in Supabase

1. Open the SMTP settings using the links above. To find them by hand, go to **Authentication**, then **Email** under Notifications, then **SMTP Settings**.
2. Turn on custom SMTP.
3. Enter these values:

   | Field        | Value                                                 |
   | ------------ | ----------------------------------------------------- |
   | Sender email | An address on your verified domain                    |
   | Sender name  | `The Record`                                          |
   | Host         | `smtp.resend.com`                                     |
   | Port         | `465`                                                 |
   | Username     | `resend` (this exact word, not an email address)      |
   | Password     | The API key from Step 2                               |

4. Save.

## Step 4: Check the rate limit

Turning on custom SMTP in the dashboard sets Supabase's limit to 30 emails per hour for the whole project. If more people than that might sign in within an hour, raise it under **Authentication**, then **Rate Limits**.

Resend has its own limits. At the time of writing, its free plan allows 100 emails a day and 3,000 a month, counted across everything the account sends. See [Resend's current limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits).

## Step 5: Check the email template

Codes are sent using the **Magic Link** template, under **Authentication**, then **Email**. It must contain `{{ .Token }}`, or the email will arrive without a code. For example:

```html
<h2>Your login code for The Record</h2>
<p>Your 6-digit verification code is:</p>
<h1>{{ .Token }}</h1>
<p>If you didn't request this code, you can ignore this email.</p>
```

## Step 6: Test it

1. Open the site for the environment you changed and sign out.
2. Request a code using an email address that's registered in that environment.
3. Check that the email arrives and the code signs you in.
4. Check that the email appears in [Resend's email log](https://resend.com/emails).

## Troubleshooting

Start with these two places:

- **Supabase:** **Logs**, then **Auth**, shows the error for each failed attempt.
- **Resend:** the [email log](https://resend.com/emails) shows every email it accepted, and whether it was delivered.

### "Supabase Auth hit a backend error"

The app shows this for any server error from Supabase, and suggests recreating the user. Check the Auth log before doing that. If it says `Error sending magic link email`, the problem is email sending, not the user's account.

Then look for the attempt in Resend's email log:

- **It isn't there:** Resend probably refused the connection or the sender. Check the host, port and username, and that the sender's domain is verified. Then create a new API key and enter it in Supabase, as the saved one may have been deleted.
- **It's there but failed:** open it to see the reason.

### The email doesn't arrive, but the app shows no error

1. Check the spam folder.
2. Find the email in Resend's log and check whether it was delivered, bounced or suppressed.

### The email arrives without a code

Add `{{ .Token }}` to the Magic Link template (Step 5).

### Rate limit errors

Check Supabase's hourly limit (Step 4) and the [Resend usage page](https://resend.com/settings/usage). Resend doesn't retry emails refused because a quota was reached, so the person needs to request a new code later.

## Keeping the API key safe

- Store the key only in Supabase's SMTP settings. Never commit it or paste it into chat or tickets.
- If a key might have been exposed, create a new one, enter it in Supabase and test sign-in. Then delete the old key in Resend.
- Anyone with access to the Resend account may be able to read sent emails, including sign-in codes. Limit who has access and turn on two-factor authentication.
