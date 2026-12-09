import {
  Baby,
  Banknote,
  Briefcase,
  Bus,
  Car,
  Coffee,
  Dumbbell,
  Ellipsis,
  Film,
  Fuel,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  PawPrint,
  PiggyBank,
  Plane,
  Shirt,
  ShoppingCart,
  Smartphone,
  TrendingUp,
  Utensils,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Category } from './types';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  cart: ShoppingCart,
  food: Utensils,
  coffee: Coffee,
  bus: Bus,
  car: Car,
  fuel: Fuel,
  home: House,
  utilities: Zap,
  health: HeartPulse,
  sport: Dumbbell,
  film: Film,
  travel: Plane,
  shirt: Shirt,
  phone: Smartphone,
  education: GraduationCap,
  kids: Baby,
  pets: PawPrint,
  gift: Gift,
  work: Briefcase,
  cash: Banknote,
  invest: TrendingUp,
  bank: Landmark,
  piggy: PiggyBank,
  other: Ellipsis,
};

/** Для категорій зі старих даних без іконки підбираємо її за назвою. */
const BY_NAME: Array<[RegExp, string]> = [
  [/продукт|супермаркет/i, 'cart'],
  [/кафе|ресторан|їжа|обід/i, 'food'],
  [/транспорт|таксі/i, 'bus'],
  [/авто|машин/i, 'car'],
  [/житло|оренд|комун/i, 'home'],
  [/здоров|лік|аптек/i, 'health'],
  [/розваг|кіно/i, 'film'],
  [/одяг|взутт/i, 'shirt'],
  [/зв.?язок|підписк|телефон/i, 'phone'],
  [/зарплат/i, 'work'],
  [/підробіт/i, 'cash'],
  [/подар|інші доходи/i, 'gift'],
];

export function iconFor(category: Pick<Category, 'icon' | 'name'> | undefined): LucideIcon {
  if (category?.icon && CATEGORY_ICONS[category.icon]) return CATEGORY_ICONS[category.icon];
  const match = category && BY_NAME.find(([re]) => re.test(category.name));
  return CATEGORY_ICONS[match?.[1] ?? 'other'];
}

export function CategoryIcon({
  category,
  size = 'md',
}: {
  category: Pick<Category, 'icon' | 'name' | 'color'> | undefined;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const Icon = iconFor(category);
  return (
    <span className={`cat-icon ${size}`} style={{ ['--cat' as string]: category?.color ?? '#a9b8a0' }}>
      <Icon aria-hidden strokeWidth={2.2} />
    </span>
  );
}
