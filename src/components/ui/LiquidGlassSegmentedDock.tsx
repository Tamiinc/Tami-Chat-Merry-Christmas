import React from 'react';
import {
  LiquidGlassWebGLSwitcher,
  type WebGLSwitcherOption,
} from '@/src/components/ui/LiquidGlassWebGLSwitcher';

export type LiquidGlassSegmentOption<T extends string = string> = WebGLSwitcherOption<T>;

interface LiquidGlassSegmentedDockProps<T extends string = string> {
  options: Array<LiquidGlassSegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'xs' | 'sm' | 'md';
  tone?: 'auto' | 'dark' | 'light';
  fullWidth?: boolean;
  equalWidth?: boolean;
  className?: string;
  pillAccent?: 'crystal' | 'brand';
}

export function LiquidGlassSegmentedDock<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  tone = 'auto',
  fullWidth = true,
  equalWidth = true,
  className = '',
  pillAccent = 'crystal',
}: LiquidGlassSegmentedDockProps<T>) {
  return (
    <LiquidGlassWebGLSwitcher<T>
      options={options}
      value={value}
      onChange={onChange}
      ariaLabel={ariaLabel}
      size={size}
      tone={tone}
      fullWidth={fullWidth}
      equalWidth={equalWidth}
      className={className}
      pillAccent={pillAccent}
    />
  );
}
