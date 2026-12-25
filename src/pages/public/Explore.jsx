import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import { Data, Heading } from '@/components/Glass'
import { Programs } from '@/components/Catalog'
import { useData } from '@/services/useData'
import { formats } from '@/services/programs'
export function Explore() {
  const [params, set] = useSearchParams()
  const [limit, more] = useState(12)
  const options = useData('/departments', '/categories')
  const apiParams = new URLSearchParams()
  for (const key of ['q', 'department', 'category', 'format', 'sort'])
    if (params.get(key))
      apiParams.set(key === 'q' ? 'search' : key, params.get(key))
  const results = useData('/programs?' + apiParams)
  const change = (key, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    set(next)
    more(12)
  }
  const reset = () => {
    set({})
    more(12)
  }
  const select = (key, label, choices) => (
    <label>
      {label}
      <select
        className="input"
        value={params.get(key) || ''}
        onChange={(e) => change(key, e.target.value)}
      >
        <option value="">All {label.toLowerCase()}</option>
        {choices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <div className="wrap page">
      <Heading
        title="Explore programs"
        detail="Find workshops, events and training across departments."
      />
      <section className="glass panel stack mb-9">
        <form
          key={params.get('q') || ''}
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            change('q', e.currentTarget.elements.search.value.trim())
          }}
        >
          <input
            type="search"
            aria-label="Search programs"
            className="input grow"
            name="search"
            placeholder="Search programs…"
            defaultValue={params.get('q') || ''}
            maxLength={160}
            onChange={(e) => {
              if (!e.target.value && params.has('q')) change('q', '')
            }}
          />
          <button className="btn primary shrink-0" aria-label="Search">
            <Search />
            <span className="hidden sm:inline">Search</span>
          </button>
        </form>
        <label>
          Starting on or after
          <input
            className="input"
            type="date"
            value={params.get('from') || ''}
            onChange={(e) => change('from', e.target.value)}
          />
        </label>
        <Data query={options}>
          {({ departments, categories }) => (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {select('category', 'Categories', categories)}
              {select('department', 'Departments', departments)}
              {select(
                'format',
                'Formats',
                formats.map((name) => ({ id: name, name })),
              )}
              <label>
                Sort by
                <select
                  className="input"
                  value={params.get('sort') || 'upcoming'}
                  onChange={(e) => change('sort', e.target.value)}
                >
                  <option value="upcoming">Start date</option>
                  <option value="recent">Newest first</option>
                  <option value="popular">Most registered</option>
                </select>
              </label>
            </div>
          )}
        </Data>
      </section>
      {results.error && params.size > 0 && (
        <button className="link mb-3" onClick={reset}>
          Reset filters
        </button>
      )}
      <Data query={results}>
        {({ programs: all }) => {
          const programs = all.filter(
            (p) =>
              !params.get('from') ||
              new Date(p.start_date) >= new Date(params.get('from') + 'T00:00'),
          )
          return (
            <>
              <div className="spread section-head">
                <h2 aria-live="polite">
                  {programs.length}{' '}
                  {programs.length === 1 ? 'program' : 'programs'}
                </h2>
                {params.size > 0 && (
                  <button className="link" onClick={reset}>
                    <X />
                    Reset filters
                  </button>
                )}
              </div>
              <Programs programs={programs.slice(0, limit)}>
                <p>
                  {params.size
                    ? 'Try a different search or clear the filters.'
                    : 'Check back when programs are published.'}
                </p>
              </Programs>
              {limit < programs.length && (
                <button
                  className="btn mt-6"
                  onClick={() => more((n) => n + 12)}
                >
                  Load more
                </button>
              )}
            </>
          )
        }}
      </Data>
    </div>
  )
}
