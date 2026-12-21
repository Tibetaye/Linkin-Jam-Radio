// The sponsorship packages from the Linkin' Jam sponsorship letter. Prices in birr, VAT included ("ዋጋው ቫትን ያካትታል").
// Every package is 3 one-minute spots a week (4 weeks a month).

export type PackageCode = "3M" | "6M" | "1Y";

export type SponsorPackage = {
  code: PackageCode;
  name: string;
  nameAm: string;
  months: number;
  ratePerSpot: number; // birr
  discountPerSpot: number; // birr off each spot
  spotsPerWeek: number;
  airtime: number; // birr
  production: number; // birr, 0 = included free
  total: number; // birr
  productions: number; // how many times the ad is re-made free of charge
  installments: number; // payment in this many parts
  benefits: string[];
  benefitsAm: string[];
};

function make(p: Omit<SponsorPackage, "spotsPerWeek" | "airtime" | "total">): SponsorPackage {
  const airtime = p.ratePerSpot * 3 * 4 * p.months;
  return { ...p, spotsPerWeek: 3, airtime, total: airtime + p.production };
}

export const SPONSOR_PACKAGES: SponsorPackage[] = [
  make({
    code: "3M", name: "3 months", nameAm: "የ3 ወር", months: 3, ratePerSpot: 1100, discountPerSpot: 100,
    production: 4000, productions: 1, installments: 1,
    benefits: [
      "Discount on the price",
      "Whenever you have new information, we announce it during your airtime",
      "Your ad is re-made free of charge once",
      "Payment in one installment within the airing period",
    ],
    benefitsAm: [
      "በገንዘብ ላይ የሚደረግ ቅናሽ (ዲስካውንት)",
      "በማንኛውም ጊዜ ድርጅቱ አዳዲስ መረጃዎች ሲኖሩት በራሱ የአየር ሰዓት ላይ ይተላለፍለታል",
      "ፕሮዳክሽኑ በነፃ 1 ጊዜ ይቀየራል",
      "ክፍያውን ማስታወቂያው እስኪጠናቀቅ ባሉት ጊዜያት ውስጥ በ1 ዙር ይፈፀማል",
    ],
  }),
  make({
    code: "6M", name: "6 months", nameAm: "የ6 ወር", months: 6, ratePerSpot: 1100, discountPerSpot: 100,
    production: 0, productions: 2, installments: 2,
    benefits: [
      "Discount on the price",
      "Whenever you have new information, we announce it during your airtime",
      "Your ad is re-made free of charge twice",
      "No competing businesses advertised on your agreed days",
      "Payment in two installments",
    ],
    benefitsAm: [
      "በገንዘብ ላይ የሚደረግ ቅናሽ (ዲስካውንት)",
      "በማንኛውም ጊዜ ድርጅቱ አዳዲስ መረጃዎች ሲኖሩት በራሱ የአየር ሰዓት ላይ ይተላለፍለታል",
      "ፕሮዳክሽኑ በነፃ 2 ጊዜ ይቀየራል",
      "አግሪመንት በሚገባባቸው ቀናቶች ተመሳሳይ ድርጅቶችን አናስገባም",
      "ክፍያው በ2 ዙር ይፈፀማል",
    ],
  }),
  make({
    code: "1Y", name: "1 year", nameAm: "የ1 ዓመት", months: 12, ratePerSpot: 1000, discountPerSpot: 200,
    production: 0, productions: 4, installments: 2,
    benefits: [
      "The biggest discount: 1,000 birr per spot",
      "Whenever you have new information, we announce it during your airtime",
      "Your ad is re-made free of charge 4 times",
      "After the advance payment, pay the rest whenever suits you within the airing period",
      "No competing businesses advertised on your agreed days",
      "Payment in two installments",
    ],
    benefitsAm: [
      "በገንዘብ ላይ የሚደረግ ቅናሽ (ዲስካውንት)",
      "በማንኛውም ጊዜ ድርጅቱ አዳዲስ መረጃዎች ሲኖሩት በራሱ የአየር ሰዓት ላይ ይተላለፍለታል",
      "ፕሮዳክሽኑ በነፃ 4 ጊዜ ይቀየራል",
      "ክፍያውን ማስታወቂያው እስኪጠናቀቅ ባሉት ጊዜያት ውስጥ ድርጅቱ ከቅድሚያ ክፍያ ውጪ ባመቸው ጊዜ ክፍያውን መፈፀም ይችላል",
      "አግሪመንት በሚገባባቸው ቀናቶች ተመሳሳይ ድርጅቶችን አናስገባም",
      "ክፍያው በ2 ዙር ይፈፀማል",
    ],
  }),
];

export function packageByCode(code?: string | null) {
  return SPONSOR_PACKAGES.find((p) => p.code === code);
}

export const birr = (n: number) => `${n.toLocaleString("en-US")} birr`;
