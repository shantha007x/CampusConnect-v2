import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, MapPin, Users, Building2 } from 'lucide-react'
import { Badge, EmptyState } from './Glass'
import { when, seats, available } from '@/services/programs'
const PROGRAM_COVERS = [
  ['cyber', '/programs/cyber.webp', /cyber|security|hack|pentest|network|forensic|crypto|firewall|\bsoc\b|infosec|threat|zero\s*trust/i],
  ['cloud', '/programs/cloud.webp', /cloud|devops|aws|azure|gcp|docker|kubernetes|\bk8s\b|linux|server|terraform|microservice|ci\/cd/i],
  ['ai', '/programs/ai.webp', /data\s*science|machine\s*learning|deep\s*learning|artificial|\bai\b|\bml\b|\bnlp\b|\bllm\b|generative|neural|analytics|tensor|pytorch/i],
  ['robotics', '/programs/robotics.webp', /robot|iot|embedded|arduino|raspberry|hardware|electronic|sensor|drone|automation|mechatronic|\bece\b|\beee\b|vlsi|circuit/i],
  ['web', '/programs/web.webp', /full\s*stack|web|code|coding|development|software|react|node|java|javascript|typescript|python|flutter|\bapp\b|mobile|\bapi\b|hackathon|programming|frontend|backend/i],
  ['cultural', '/programs/cultural.webp', /cultural|music|dance|\bart\b|fest|concert|drama|theatre|photo|film|fashion|talent|literary|creative/i],
  ['sports', '/programs/sports.webp', /sport|athletic|cricket|football|badminton|chess|fitness|yoga|marathon|tournament|match|wellness|game/i],
  ['career', '/programs/career.webp', /placement|career|symposium|conference|research|seminar|talk|summit|interview|resume|leadership|startup|entrepreneur|business|\bmba\b|workshop/i],
]

function hashText(text) {
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  }
  return hash
}

export function programCover(p = {}) {
  const primary = `${p.title || ''} ${p.category_name || ''}`
  const foundPrimary = PROGRAM_COVERS.find(([, , re]) => re.test(primary))
  if (foundPrimary) return foundPrimary[1]
  const details = `${p.description || ''}`.slice(0, 300)
  const foundDetails = PROGRAM_COVERS.find(([, , re]) => re.test(details))
  if (foundDetails) return foundDetails[1]
  const index = hashText(String(p.id || p.title || 'campus')) % PROGRAM_COVERS.length
  return PROGRAM_COVERS[index][1]
}

export function Art({ p }) {
  const src = programCover(p)
  return (
    <div
      aria-hidden="true"
      className="art"
      style={{ backgroundImage: `url(${src})` }}
    />
  )
}
export function Programs({ programs, children }) {
  if (!programs.length) return <EmptyState title="No programs found">{children}</EmptyState>
  return (
    <div className="tiles">
      {programs.map((p) => (
        <Link key={p.id} className="card program" to={'/programs/' + p.id}>
          <div className="cover">
            <Art p={p} />
            <span className="tag">{p.category_name}</span>
            <span className="go">
              <ArrowUpRight />
            </span>
          </div>
          <div className="stack grow p-5">
            <div>
              <div className="sub mb-2">
                {p.department_code} · {p.format}
              </div>
              <h3>{p.title}</h3>
            </div>
            <div className="mt-auto">
              <div className="meta">
                <span>
                  <CalendarDays />
                  {when(p.start_date)}
                </span>
              </div>
              {p.venue && (
                <div className="meta mt-2">
                  <span>
                    <MapPin />
                    {p.venue}
                  </span>
                </div>
              )}
            </div>
            <div className="spread pt-4 border-t border-white/10">
              <Badge status={p.status} />
              <small className="row">
                <Users />
                {available(p)
                  ? seats(p)
                    ? seats(p) + ' seats left'
                    : 'Waitlist'
                  : p.registered_count + ' registered'}
              </small>
            </div>
          </div>
        </Link>
      ))}
    </div>
  )
}
export function Departments({ list }) {
  return (
    <div className="tiles">
      {list.map((d) => (
        <Link className="card panel gap-4" key={d.id} to={'/departments/' + d.id}>
          <div className="spread">
            <div className="row">
              <span className="tile-icon">
                <Building2 />
              </span>
              <strong>{d.code}</strong>
            </div>
            <ArrowUpRight />
          </div>
          <h3>{d.name}</h3>
          {d.description && <p className="sub">{d.description}</p>}
          <div className="meta mt-auto">
            <span>{d.program_count} programs</span>
            <span>{d.faculty_count} faculty</span>
            <span>{d.student_count} students</span>
          </div>
        </Link>
      ))}
    </div>
  )
}
