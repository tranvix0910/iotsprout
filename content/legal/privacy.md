---
title: "Privacy policy"
description: "What information IoTSprout collects, why, who else sees it, and how to delete it."
status: draft
lastUpdated: "[DATE]"
---

> **Draft: have this reviewed by a lawyer before launch.**
>
> Text in square brackets, such as [OWNER NAME], must be filled in by the site owner. Sections marked "(later)" describe features that are planned but not built yet; remove them if they are not live when this page is published.

# Privacy policy

Last updated: [DATE]

This page explains what information IoTSprout collects when you use it, why we need it, who else can see it, and how you can see or delete it. We try to collect as little as possible.

## Who we are

IoTSprout is a website for learning the Internet of Things (IoT) step by step. It is run by [OWNER NAME], based in [COUNTRY]. In this policy, "we" and "us" mean [OWNER NAME]. "You" means anyone who uses the site.

If you have a question about your information, write to [CONTACT EMAIL].

## The short version

- You can use the lessons and the simulator **without an account**. We do not ask for your name or email until you choose to sign in.
- If you sign in, we store your email address, your saved projects and your lesson progress so you can come back to them.
- We do **not** sell your information, and we do **not** show ads. [OWNER: confirm both before launch.]
- We use cookies only to keep you signed in and to protect the sign-in form. We do not use cookies for tracking.
- You can download your projects, and you can ask us to delete your data.

## Words used on this page

- **Personal data**: any information that can identify you, such as your email address.
- **Cookie**: a small piece of text a website stores in your browser so it can remember you between pages.
- **Local storage**: space in your own browser where a website can keep data. It stays on your device and is not sent to us.
- **Service provider**: another company we pay or use to run part of the site, such as hosting.

## What we collect and why

### When you use the site without an account

- **Your circuits and code stay in your browser.** The simulator runs on your own device. Unsaved work is kept in your browser's local storage so it survives a page reload. We cannot see it.
- **Code you compile.** When you run a sketch, your browser sends its code to our compiler, which turns it into a program the simulated Arduino can run. To keep the compiler fast, it remembers recent results in its memory for a short time: a fingerprint of your code (a short code computed from it, which cannot be turned back into the code) and the compiled result, including any error messages, which can quote lines of your code. This is not linked to your name or account. Older results are dropped as new ones arrive, and all of it disappears when the compiler restarts. **Do not put passwords or other secrets in your code.**
- **Technical data.** Like every website, our servers receive your IP address (the number that identifies your internet connection) and basic details about your browser with each request. We use the IP address to stop abuse, for example to limit how many compiles one person can start in a minute. [OWNER: state how long server logs are kept, for example "We delete these logs after 30 days."]

### When you create an account

You can sign in with GitHub, with Google, or with a one-time link sent to your email address (a "magic link"). We never see your GitHub or Google password.

When you sign in, we store:

- **Account details**: your email address, and the name and profile picture your GitHub or Google account shares with us, if any. We use them to identify your account and show who is signed in.
- **Saved projects**: the circuits and code you choose to save, with their names and dates.
- **Lesson progress**: which lessons and steps you finished, your checkpoint and quiz results, and when.
- **Certificates**: when you finish a course, we create a certificate with your name, the course name, the date and a unique ID.
- **Sign-in session**: a cookie that keeps you signed in (see "Cookies" below).

We use this information only to run your account and show you your own work and progress.

### Things you choose to make public

Some features let you share your work. When you use them, other people can see what you shared:

- **Public projects.** If you make a project public, anyone with its link can open a read-only copy and copy ("fork") it into their own account. [OWNER: confirm what is shown with a public project, for example your display name.] You can make the project private again or delete it at any time. Copies other people already made are theirs.
- **Certificates.** A certificate page can be opened by anyone who has its link. It shows the name on the certificate, the course and the date. [OWNER: decide whether learners can choose the name shown or hide a certificate, and update this sentence.]

### Error reports (optional)

If something breaks, we may use **Sentry**, an error tracking service, to receive a report about the error. A report can include the page you were on, your browser and operating system, the error message and the steps that led to it. [OWNER: when Sentry is turned on, configure it not to send IP addresses, email addresses or code, confirm that here, or remove this section if Sentry is not used.]

### Visitor statistics (optional)

We may use **Plausible Analytics** to count visits, for example how many people opened a lesson. Plausible does not use cookies and does not build a profile of you. It does not store your IP address. It turns your IP address and browser details into a random code that changes every day, so it can count unique visitors without knowing who they are. [OWNER: remove this section if Plausible is not used.]

### IoT dashboards and MQTT (later)

A later version of IoTSprout will let you send data from your simulated or real devices to an online dashboard. It will use **MQTT**, a common way for IoT devices to send small messages. If you use this feature:

- We store the messages your devices send, the dashboards you build and the device login details we create for you.
- Each account can only read and write its own messages.
- If you connect a real device, it will send data to our server from your network.
- [OWNER: state how long device messages are kept before they are deleted automatically.]

### What we do not collect

- We do not ask for your age, address, phone number or payment details.
- We do not collect information about you from data brokers or other websites.
- We do not use your data to train artificial intelligence models. [OWNER: confirm.]

## Cookies

We use these cookies:

| Cookie          | What it does                                                                              | How long it lasts                       |
| --------------- | ----------------------------------------------------------------------------------------- | --------------------------------------- |
| Sign-in session | Keeps you signed in. Only set if you sign in.                                             | Until you sign out, or [SESSION LENGTH] |
| Sign-in helpers | A security token that protects the sign-in form, and the page to return to after sign-in. | Until you close your browser            |

These cookies are needed for the site to work, so we do not ask for permission before setting them. We do not use advertising or tracking cookies.

The site also uses your browser's local storage for unsaved work and settings. That data stays on your device.

## Why we are allowed to use your data

Some privacy laws, such as the European Union's General Data Protection Regulation (GDPR), require us to name a legal reason for each use of your data. Ours are:

- **To provide the service you asked for** (your account, saved projects, progress and certificates).
- **Our legitimate interest** in keeping the site safe and working (abuse limits, server logs, error reports, visitor counts). We keep these uses small and do not use them to identify you.
- **Your consent**, where the law requires it. You can withdraw it at any time.

[OWNER: a lawyer should confirm this list for the countries you serve.]

## Who else sees your data

We share data only with service providers that help us run IoTSprout, and only what they need:

| Provider             | What they do                        | What they receive                    |
| -------------------- | ----------------------------------- | ------------------------------------ |
| [HOSTING PROVIDER]   | Runs the website and the compiler   | All data needed to run the site      |
| [DATABASE PROVIDER]  | Stores accounts, projects, progress | Account details, projects, progress  |
| GitHub or Google     | Sign-in, if you choose them         | That you are signing in to IoTSprout |
| [EMAIL PROVIDER]     | Sends magic sign-in links           | Your email address                   |
| Sentry (optional)    | Error reports                       | Error details, browser type          |
| Plausible (optional) | Visitor counts                      | Page address, browser type, country  |

Some of these providers may store data outside your country, for example in the United States. [OWNER: list the real providers, where they store data, and the safeguards they use, such as Standard Contractual Clauses.]

We may also share data if the law requires it, for example a valid court order, or to protect people from harm. If IoTSprout is ever transferred to a new owner, your data would move with it, and we would tell you first.

We never sell your personal data.

## How long we keep it

- **Account, projects, progress and certificates**: until you delete them or your account.
- **Compiler memory**: until newer results push it out, and never longer than until the compiler restarts.
- **Server logs**: [LOG RETENTION PERIOD].
- **Error reports**: [SENTRY RETENTION PERIOD], if Sentry is used.
- **Backups**: we keep daily backups of the database for [BACKUP RETENTION PERIOD]. Deleted data disappears from backups after that time.

## Your choices and rights

You can:

- **See and download your data.** Projects can be downloaded as files from the editor. To get a copy of everything else, write to [CONTACT EMAIL].
- **Correct your data.** Change your project names and code in the editor. For account details, write to us.
- **Delete your data.** Delete projects in the editor. To delete your whole account, [OWNER: describe the account deletion button, or "write to [CONTACT EMAIL]"]. We delete it within [NUMBER] days.
- **Object or ask us to stop** using your data for a purpose described here.
- **Complain** to your local data protection authority if you think we have handled your data badly. We would like the chance to fix it first, so please write to us.

We will answer within one month. We may ask you to prove the account is yours before we act.

## Children

IoTSprout is meant for beginners of all ages, including students. You must be at least [MINIMUM AGE] years old to create an account. If you are younger, ask a parent, guardian or teacher to help you, or use the site without an account.

If you are a parent and believe your child gave us personal data without your permission, write to [CONTACT EMAIL] and we will delete it.

[OWNER: a lawyer should check the minimum age and consent rules for your country and your users' countries, such as COPPA in the United States and the GDPR's age rules in Europe.]

## Security

We protect your data with common safeguards: encrypted connections (HTTPS) and sign-in without passwords, so there is no IoTSprout password to steal. [OWNER: describe who can access the database.] The compiler that runs your code is isolated and has no internet access. No system is perfectly secure, so if we learn of a breach that affects you, we will tell you and the relevant authorities as the law requires.

## Changes to this policy

If we change this policy, we will update the date at the top. If a change is important, we will tell signed-in users by email or with a notice on the site before it takes effect.

## Contact

[OWNER NAME]
[COUNTRY]
[CONTACT EMAIL]
