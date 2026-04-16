import {
  BarChart as ReBarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer
} from 'recharts'
import { formatCRC } from '../utils'

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="bg-white dark:bg-surface-card-dark shadow-card rounded-ios px-3 py-2 text-xs">
      <p className="font-semibold text-black dark:text-white mb-0.5">{label}</p>
      <p className="text-ios-blue font-medium">{formatCRC(payload[0].value)}</p>
    </div>
  )
}

export default function WeekBarChart({ data }) {
  if (!data?.length) return null

  const max = Math.max(...data.map(d => d.total))

  return (
    <ResponsiveContainer width="100%" height={160}>
      <ReBarChart data={data} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" vertical={false} />
        <XAxis
          dataKey="name"
          tick={{ fontSize: 11, fill: '#9CA3AF' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 10, fill: '#9CA3AF' }}
          axisLine={false}
          tickLine={false}
          tickFormatter={v => v >= 1000 ? `${Math.round(v / 1000)}k` : v}
        />
        <Tooltip content={<CustomTooltip />} cursor={{ fill: 'rgba(0,122,255,0.06)' }} />
        <Bar dataKey="total" fill="#007AFF" radius={[6, 6, 0, 0]} maxBarSize={48} />
      </ReBarChart>
    </ResponsiveContainer>
  )
}
