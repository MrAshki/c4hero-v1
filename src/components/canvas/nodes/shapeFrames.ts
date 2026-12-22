import type { CSSProperties } from 'react'

export interface Frame {
  outline: string
  detail?: string
  layout: CSSProperties
}

// The middle grid track holds the content. The other tracks grow with it,
// keeping labels inside the contour even when the description wraps.
const oval = 'M0 50A50 50 0 1 0 100 50A50 50 0 1 0 0 50Z'
const ovalLayout = { paddingInline: 46, gridTemplateRows: '1fr 4fr 1fr' }
const frames = new Map<string, Frame>([
  ['WebBrowser', {
    outline: 'M3 0H97Q100 0 100 5V95Q100 100 97 100H3Q0 100 0 95V5Q0 0 3 0Z',
    detail: 'M0 16H100M5 8H6M10 8H11M15 8H16M25 8H94',
    layout: { gridTemplateRows: '1fr 5fr', padding: '8px 16px 16px' },
  }],
  ['MobileDevicePortrait', {
    outline: 'M8 0H92Q100 0 100 6V94Q100 100 92 100H8Q0 100 0 94V6Q0 0 8 0Z',
    detail: 'M40 5H60M32 95H68',
    layout: { minHeight: 290, width: 210, minWidth: 210, padding: '24px 16px', gridTemplateRows: '1fr 7fr 1fr' },
  }],
  ['MobileDeviceLandscape', {
    outline: 'M4 0H96Q100 0 100 8V92Q100 100 96 100H4Q0 100 0 92V8Q0 0 4 0Z',
    detail: 'M4 40V60M96 32V68',
    layout: { minHeight: 132, padding: '16px 24px' },
  }],
  ['Component', {
    outline: 'M6 0H100V100H6V79H0V63H6V37H0V21H6Z',
    detail: 'M6 21H12V37H6M6 63H12V79H6',
    layout: { padding: '16px 14px 16px 40px' },
  }],
  ['Robot', {
    outline: 'M12 12H88Q94 12 94 24V36H100V73H94V88Q94 100 88 100H12Q6 100 6 88V73H0V36H6V24Q6 12 12 12Z',
    detail: 'M50 12V0M48 0H52M0 36H6V73M100 36H94V73',
    layout: { gridTemplateRows: '1fr 6fr', padding: '8px 26px 16px' },
  }],
  ['Cylinder', {
    outline: 'M0 10C0 -3 100 -3 100 10V90C100 103 0 103 0 90Z',
    detail: 'M0 10C0 23 100 23 100 10',
    layout: { gridTemplateRows: '2fr 6fr 1fr', paddingInline: 16 },
  }],
  ['Pipe', {
    outline: 'M9 0H91C103 0 103 100 91 100H9C-3 100 -3 0 9 0Z',
    detail: 'M91 0C79 0 79 100 91 100',
    layout: { padding: '16px 55px 16px 32px' },
  }],
  ['Folder', {
    outline: 'M0 5Q0 0 3 0H35L43 14H97Q100 14 100 19V95Q100 100 97 100H3Q0 100 0 95Z',
    detail: 'M0 14H43',
    layout: { gridTemplateRows: '1fr 5fr', padding: '8px 16px 16px' },
  }],
  ['Hexagon', {
    outline: 'M13 0H87L100 50L87 100H13L0 50Z',
    layout: { padding: '16px 42px' },
  }],
  ['Diamond', {
    outline: 'M50 0L100 50L50 100L0 50Z',
    layout: { width: 340, maxWidth: 340, paddingInline: 88, gridTemplateRows: '1fr 2fr 1fr' },
  }],
  ['Cloud', {
    outline: 'M18 100C-4 100 -5 52 9 42C5 12 24 4 34 16C43 -9 69 -3 73 19C88 9 96 28 92 44C106 56 102 100 83 100Z',
    layout: { gridTemplateRows: '1fr 3fr', padding: '6px 34px 16px' },
  }],
  ['Ellipse', { outline: oval, layout: ovalLayout }],
  ['Circle', { outline: oval, layout: { ...ovalLayout, width: 260, aspectRatio: '1' } }],
])

export function frameFor(shape?: string) {
  return frames.get(shape ?? '')
}
