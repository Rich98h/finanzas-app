import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from 'recharts'
import { formatCRC } from '../utils'

function CustomTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const { name, value } = payload[0].payload
  return (
    <div className="bg-white dark:bg-surface-card-dark shadow-card rounded-ios px-3 py-2 text-xs">
      <p className="font-semibold text-black dark:text-white">{name}</p>
      <p className="text-ios-gray">{formatCRC(value)}</p>
    </div>
  )
}

export default function DonutChart({ data }) {
  if (!data?.length) return (
    <div className="h-48 flex items-center justify-center text-ios-gray text-subhead">
      Sin datos este mes
    </div>
  )

  const total = data.reduce((a, d) => a + d.value, 0)

  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={200}>
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={58}
            outerRadius={85}
            paddingAngle={2}
            dataKey="value"
          >
            {data.map((entry, i) => (
              <Cell key={i} fill={entry.color} stroke="none" />
            ))}
          </Pie>
          <Tooltip content={<CustomTooltip />} />
        </PieChart>
      </ResponsiveContainer>

      {/* Centro del donut */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <p className="text-caption2 text-ios-gray font-medium">Total</p>
        <p className="text-footnote font-bold text-black dark:text-white"
           style={{ fontVariantNumeric: 'tabular-nums' }}>{formatCRC(total)}</p>
      </div>

      {/* Leyenda */}
      <div className="flex flex-wrap gap-x-3 gap-y-1.5 justify-center mt-2 px-2">
        {data.slice(0, 6).map((d, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: d.color }} />
            <span className="text-caption2 text-ios-gray">{d.name}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
