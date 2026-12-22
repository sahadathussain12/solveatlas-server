// Fixed country list so filters never fragment ("Bangladesh" vs "BD").
// The client builds its country select from the same names.
export const COUNTRIES = [
  "Bangladesh", "India", "Pakistan", "Nepal", "Sri Lanka", "Bhutan",
  "Maldives", "Afghanistan", "Myanmar", "Thailand", "Malaysia",
  "Singapore", "Indonesia", "Philippines", "Vietnam", "China", "Japan",
  "South Korea", "United Arab Emirates", "Saudi Arabia", "Qatar",
  "Kuwait", "Oman", "Bahrain", "Turkey", "Egypt", "Nigeria", "Kenya",
  "South Africa", "United Kingdom", "Ireland", "Germany", "France",
  "Spain", "Italy", "Netherlands", "Sweden", "Norway", "Poland",
  "United States", "Canada", "Mexico", "Brazil", "Argentina",
  "Australia", "New Zealand", "Russia", "Ukraine", "Iran", "Iraq",
  "Other",
];

export function isCountry(value) {
  return typeof value === "string" && COUNTRIES.includes(value);
}
