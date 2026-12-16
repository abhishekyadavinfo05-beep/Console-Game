import {
  Compass,
  Crown,
  Flame,
  Gem,
  Rocket,
  Shield,
  Star,
  Zap,
} from 'lucide-react';
import { AvatarId } from '../shared/types';

interface PlayerAvatarProps {
  avatar: AvatarId;
  color: string;
  size?: number;
  className?: string;
}

export function PlayerAvatar({ avatar, color, size = 18, className = '' }: PlayerAvatarProps) {
  const props = { size, style: { color }, className };
  switch (avatar) {
    case 'bolt':
      return <Zap {...props} />;
    case 'flame':
      return <Flame {...props} />;
    case 'star':
      return <Star {...props} />;
    case 'gem':
      return <Gem {...props} />;
    case 'rocket':
      return <Rocket {...props} />;
    case 'crown':
      return <Crown {...props} />;
    case 'shield':
      return <Shield {...props} />;
    case 'compass':
      return <Compass {...props} />;
    default:
      return <Zap {...props} />;
  }
}
