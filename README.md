# SBETS

An expense book for UPI payments. Scan the code before you pay, and the payment is in the book.

**[Open it in the browser](https://nodenexus.github.io/SBETS/app/)** or **[get the Android app](https://github.com/NodeNexus/SBETS/releases/latest)**

[![Three pages of SBETS: the cover with what is safe to spend today, the entries of a month, and the insights](https://nodenexus.github.io/SBETS/preview.png)](https://nodenexus.github.io/SBETS/)

## What it does

- **Scans and pays.** It reads UPI links and Bharat QR codes with the camera or from a picture, opens your UPI app with the amount filled in, and writes the payment down when you are back.
- **Tells you what is safe to spend today.** You set a monthly limit. SBETS keeps the money for open bills aside and divides the rest over the days that are left.
- **Remembers what comes back.** Rent, recharges, subscriptions and a salary have their own dates. SBETS notices payments that repeat and offers to add them.
- **Splits with friends.** It counts who owes whom, and shows a UPI code with the right amount to collect it.
- **Saves you the typing.** Paste the message of your bank, or load a statement as CSV. You see every payment before it goes into the book.
- **Shows where the money goes.** Months, weekdays, shops, and what changed against the months before.
- **Keeps it to itself.** No account, no server, no tracking. It works without a connection.

### The Android app

It has everything above, and also:

- a widget with what is safe to spend today, and a "Scan" tile next to the torch
- a notification on the morning a bill is due
- a lock with your fingerprint, your face or the PIN of the phone
- a copy of the book for each of the last 14 days you used it
- updates from inside the app

The app is 0.4 MB, because it uses the same page as the website and no libraries. It needs Android 8 or newer. It is not in the Play Store, so Android asks once whether your browser may install it.

## Good to know

- SBETS cannot see your bank account. When your UPI app does not say whether a payment went through, SBETS asks you.
- Some UPI apps refuse payments that start in another app. Then scan the code in your UPI app and write the payment in afterwards.
- The book is only on your device. Save a backup now and then, under Settings.
- The app asks for no access to your SMS or notifications. You paste a message when you want it read.

## Run it

There is nothing to install and nothing to build:

```bash
git clone https://github.com/NodeNexus/SBETS.git
cd SBETS
npx serve .
```

The camera needs https or `localhost`.

For the Android app, open the `android` folder in Android Studio, or:

```bash
cd android
./gradlew assembleDebug
```

## How it is made

| Folder | What is in it |
| --- | --- |
| `book/` | The book itself: money, dates, bills, plans, and the readers for codes, messages and statements. No page code, so Node can test all of it. |
| `ui/` | The pages, with Preact and htm. No build step. |
| `android/` | A window for the page in Kotlin, with the widget, the lock, the reminders and the updater. |
| `vendor/` | Preact with htm, jsQR and qrcode-generator, with their licences. |

Amounts are whole paise, so nothing is lost to rounding. A scanned link goes to the UPI app exactly as the shop made it, because shop codes carry references that the bank checks. The page may only load its own files (`default-src 'self'`), and in the Android app every other address is answered with "not found".

## Tests

```bash
npm test
cd android && ./gradlew testDebugUnitTest
```

The tests check the money, the months, bills, splits, codes, files, and the message and statement formats of Indian banks. They also make sure that all parts of a version carry the same number.

## Publish a version

1. Raise the version in `package.json`, `version.js` and `sw.js`, and write down what is new. `npm test` tells you when one is missing.
2. Put the page into the `app` folder of the `gh-pages` branch. Open pages then offer the update by themselves.
3. Build the app with `./gradlew assembleRelease`, and make its description:
   ```bash
   node android/describe-update.mjs "What is new, one line for each thing"
   ```
4. Make a GitHub release with `sbets.apk` and `update.json`. Installed apps find it within half a day.

An update has to be signed with the same key as the installed app, or the phone refuses it.

## Licence

[MIT](LICENSE). The libraries, the icons and the typeface have their own: [vendor/LICENSES.txt](vendor/LICENSES.txt) and [fonts/OFL.txt](fonts/OFL.txt).
