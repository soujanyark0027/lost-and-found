import React, { useId, useState } from 'react';

interface AccessibleTooltipProps {
  content: string;
  children: React.ReactElement<React.HTMLAttributes<HTMLElement>>;
  placement?: 'top' | 'bottom';
}

export function AccessibleTooltip({
  content,
  children,
  placement = 'top',
}: AccessibleTooltipProps) {
  const [visible, setVisible] = useState(false);
  const tooltipId = useId();

  const childWithHandlers = React.cloneElement(children, {
    'aria-describedby': visible ? tooltipId : children.props['aria-describedby'],
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      setVisible(true);
      children.props.onMouseEnter?.(e);
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      setVisible(false);
      children.props.onMouseLeave?.(e);
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      setVisible(true);
      children.props.onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      setVisible(false);
      children.props.onBlur?.(e);
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === 'Escape') {
        setVisible(false);
      }
      children.props.onKeyDown?.(e);
    },
  });

  return (
    <span className="relative inline-flex items-center">
      {childWithHandlers}
      {visible && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute left-1/2 z-50 w-max max-w-xs -translate-x-1/2 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg ${
            placement === 'top' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          {content}
        </span>
      )}
    </span>
  );
}
