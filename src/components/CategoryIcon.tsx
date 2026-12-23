import {
  BookOpen,
  Briefcase,
  CreditCard,
  KeyRound,
  Package,
  Shirt,
  Smartphone,
  Wallet,
} from 'lucide-react';

interface CategoryIconProps {
  category: string;
  className?: string;
}

export function CategoryIcon({ category, className = 'w-5 h-5' }: CategoryIconProps) {
  switch (category) {
    case 'Electronics':
      return <Smartphone className={className} aria-hidden="true" />;
    case 'ID Card':
      return <CreditCard className={className} aria-hidden="true" />;
    case 'Keys':
      return <KeyRound className={className} aria-hidden="true" />;
    case 'Wallet':
      return <Wallet className={className} aria-hidden="true" />;
    case 'Books':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'Clothing':
      return <Shirt className={className} aria-hidden="true" />;
    case 'Bag':
      return <Briefcase className={className} aria-hidden="true" />;
    default:
      return <Package className={className} aria-hidden="true" />;
  }
}
