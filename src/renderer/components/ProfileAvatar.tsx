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
    fontSize: Math.max(13, Math.round(size * 0.4)),
    background: 'linear-gradient(140deg, ' + colors.from + ' 0%, ' + colors.via + ' 48%, ' + colors.to + ' 100%)',
    ['--pa-glow' as string]: colors.via + '66'
  };
  return (
    <span className={'pa' + (className ? ' ' + className : '')} style={style} aria-hidden="true">
      {initialsOf(name || 'V')}
      {running && <span className="pa__status" />}
    </span>
  );
}
