export default function ComingSoon({ title, emoji, description }) {
  return (
    <div className="flex flex-col items-center justify-center py-32 text-center">
      <div className="text-6xl mb-4">{emoji}</div>
      <h1 className="text-2xl font-bold text-gray-900 mb-2">{title}</h1>
      <p className="text-gray-400 max-w-sm">{description}</p>
      <span className="mt-4 text-xs bg-pink-50 text-pink-400 border border-pink-100 px-3 py-1 rounded-full">
        Coming in Phase 2
      </span>
    </div>
  )
}
