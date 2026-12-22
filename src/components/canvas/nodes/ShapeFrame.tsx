import type { Frame } from './shapeFrames'

interface FrameProps {
  frame: Frame
  fill: string
  stroke: string
  width: number
  line: string
}

export function ShapeFrame({ frame, fill, stroke, width, line }: FrameProps) {
  const dash = line === 'dashed' ? `${3 * width} ${2 * width}` : line === 'dotted' ? `0 ${2 * width}` : undefined
  return (
    <svg aria-hidden="true" className="c4-shape-frame" viewBox="0 0 100 100" preserveAspectRatio="none"
      stroke={stroke} strokeWidth={width} strokeLinejoin="round" strokeLinecap="round">
      <path d={frame.outline} fill={fill} strokeDasharray={dash} vectorEffect="non-scaling-stroke" />
      {frame.detail && <path d={frame.detail} fill="none" vectorEffect="non-scaling-stroke" />}
    </svg>
  )
}
