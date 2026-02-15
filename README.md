# SBETS

An expense book for UPI payments. Scan the code before you pay, and the payment is in the book.

**[Open the app](https://nodenexus.github.io/SBETS/)**

[![SBETS, shown in its browser demo](https://nodenexus.github.io/SBETS/preview.png)](https://nodenexus.github.io/SBETS/)

## What it does

- Reads UPI codes with the camera or from a pasted payment link, and fills in the shop, the amount and a category.
- Opens your UPI app for the payment and keeps the entry ready until you come back.
- Adds up each month in a chart, and warns before a budget is used up.
- Searches, filters, and saves everything as a CSV file that a spreadsheet can open.
- Works without a connection once it was open, and can be added to the home screen.

## Run it

1. Get the code:
   ```bash
   git clone https://github.com/NodeNexus/SBETS.git
   cd SBETS
   npx serve .
   ```
2. Open the address it prints. There is nothing to install and no server part. The camera needs https or `localhost`.

## How it works

A UPI code is a link such as `upi://pay?pa=shop@bank&pn=Shop&am=120`. SBETS reads the name and the amount from it and guesses the category from the name. You see everything before it is saved.

## Tested

12 tests for reading codes, money without rounding errors, months, budgets and CSV files.

```bash
node --test
```

## Good to know

- SBETS cannot see whether a payment went through. Save the entry after you paid.
- The book is in one browser on one device. Save a CSV now and then as a backup.
- Reading codes with the camera needs a browser with a barcode reader, such as Chrome on Android. Pasting a link works everywhere.

## Licence

[MIT](LICENSE)
