/** The categories everybody starts with. Your own ones are kept in the book next to these. */
export const SPENDING = [
  { name: 'Food', icon: 'utensils' }, { name: 'Groceries', icon: 'shopping-basket' }, { name: 'Transport', icon: 'bus' },
  { name: 'Fuel', icon: 'fuel' }, { name: 'Shopping', icon: 'shopping-bag' }, { name: 'Bills', icon: 'receipt-text' },
  { name: 'Rent', icon: 'house' }, { name: 'Health', icon: 'heart-pulse' }, { name: 'Entertainment', icon: 'clapperboard' },
  { name: 'Education', icon: 'graduation-cap' }, { name: 'Travel', icon: 'plane' }, { name: 'Family', icon: 'users' },
  { name: 'Savings', icon: 'piggy-bank' }, { name: 'Other', icon: 'shapes' },
];
export const INCOME = [
  { name: 'Salary', icon: 'briefcase' }, { name: 'Business', icon: 'store' }, { name: 'Refund', icon: 'undo-2' },
  { name: 'Interest', icon: 'percent' }, { name: 'Gift', icon: 'gift' }, { name: 'Other income', icon: 'coins' },
];

/** The first line that matches wins, so the narrow words come before the wide ones such as "store". */
const HINTS = [
  ['Groceries', /kirana|grocer|dairy|milk|bigbasket|blinkit|zepto|instamart|dmart|d-mart|supermarket|provision|vegetable|sabzi|fruit|ration/],
  ['Food', /swiggy|zomato|pizza|burger|cafe|café|coffee|\btea\b|chai|restaurant|bakery|dhaba|sweets|canteen|\bmess\b|biryani|kitchen|juice|hotel|eatclub|domino|mcdonald|\bkfc\b|snacks|tiffin/],
  ['Fuel', /petrol|diesel|\bfuel|filling station|indian ?oil|iocl|hpcl|bpcl|bharat petroleum|hindustan petroleum|\bhp pay|\bcng\b/],
  ['Transport', /\buber|\bola\b|rapido|metro|\bbus\b|auto|taxi|\bcab\b|parking|fastag|\btoll\b|namma yatri|local train/],
  ['Travel', /irctc|railway|redbus|makemytrip|goibibo|ixigo|indigo|air ?india|akasa|spicejet|airbnb|\boyo\b|resort|flight|cleartrip/],
  ['Rent', /\brent\b|landlord|hostel|\bpg\b|housing society|maintenance/],
  ['Bills', /electric|mseb|msedcl|bescom|tata power|adani|\bjio\b|airtel|vodafone|\bvi\b|bsnl|recharge|broadband|\bact fibernet|\bgas\b|insurance|\blic\b|water bill|municipal|\bdth\b|postpaid/],
  ['Entertainment', /netflix|spotify|hotstar|\bpvr\b|inox|bookmyshow|cinema|movie|\bgame|steam|youtube|prime video|sonyliv|zee5/],
  ['Health', /pharma|medical|medicine|chemist|hospital|clinic|apollo|1mg|pharmeasy|netmeds|doctor|\bdr\b|dental|diagnost|\blab\b|\bgym\b|cult\.?fit/],
  ['Education', /school|college|university|tuition|course|udemy|coursera|exam|library|stationery|book ?shop|book ?store/],
  ['Savings', /zerodha|groww|mutual fund|\bsip\b|upstox|\bppf\b|\bnps\b|fixed deposit|kuvera|\bgold\b/],
  ['Shopping', /amazon|flipkart|myntra|ajio|decathlon|meesho|nykaa|croma|reliance|\bmart\b|bazaar|store|mall|fashion|garment|electronics|footwear/],
];
const INCOME_HINTS = [
  ['Salary', /salary|payroll|stipend|wages/], ['Refund', /refund|reversal|reversed|cashback/],
  ['Interest', /interest|\bint\.?\s?pd|dividend/],
];

export const guessCategory = (name, kind = 'out') => {
  const words = name.trim().toLowerCase();
  const found = (kind === 'in' ? INCOME_HINTS : HINTS).find(([, pattern]) => pattern.test(words));
  return found ? found[0] : kind === 'in' ? 'Other income' : 'Other';
};
