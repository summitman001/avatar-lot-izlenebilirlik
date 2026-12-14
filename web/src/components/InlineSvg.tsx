import type { CSSProperties } from 'react'

// Kendi depomuzdaki güvenilir SVG varlıklarını currentColor ile tema uyumlu basar.
export function InlineSvg({
  svg,
  size,
  width,
  height,
  className,
  'aria-hidden': ariaHidden = true,
}: {
  svg: string
  size?: number
  width?: number
  height?: number
  className?: string
  'aria-hidden'?: boolean
}) {
  const style: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: width ?? size,
    height: height ?? size,
  }
  return (
    <span
      className={className ? `inline-svg ${className}` : 'inline-svg'}
      style={style}
      aria-hidden={ariaHidden}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
