import { themeColors } from '../../shared/presets';
import { initialsOf } from '../lib/format';
import './avatar.css';

export interface ProfileAvatarProps {
  name: string;
  colorTheme: string;
  size?: number;
  radius?: number;
  running?: boolean;
  className?: string;
}

export function ProfileAvatar({ name, colorTheme, size = 46, radius, running, className }: ProfileAvatarProps) {
  const colors = themeColors(colorTheme);
  const style: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: radius ?? Math.round(size * 0.31),
    fontSize: Math.max(10, Math.round(size * 0.39)),
    ['--avatar-from' as string]: colors.from,
    ['--avatar-hue' as string]: colors.via,
    ['--avatar-deep' as string]: colors.to
  };
  return (
    <span className={'pa' + (className ? ' ' + className : '')} style={style} aria-hidden="true">
      {initialsOf(name || 'V')}
      {running && <span className="pa__status" />}
    </span>
  );
}
