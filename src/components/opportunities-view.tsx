'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, SlidersHorizontal, ArrowUpDown, Filter, Globe } from 'lucide-react';
import type { Opportunity } from '@/lib/types';
import { OpportunityCard } from './opportunity-card';

export function OpportunitiesView({
  items,
  heading = 'Discover opportunities',
  subheading = 'Find your next internship, hackathon, scholarship or open-source program.',
  savedOnly = false,
}: {
  items: Opportunity[];
  heading?: string;
  subheading?: string;
  savedOnly?: boolean;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All opportunities');
  const [sort, setSort] = useState('recommended');

  const filtered = useMemo(
    () =>
      items
        .filter(
          (o) =>
            (category === 'All opportunities' || o.category === category) &&
            `${o.title} ${o.organization} ${o.category} ${o.description} ${(o.skills || []).join(' ')}`
              .toLowerCase()
              .includes(query.toLowerCase())
        )
        .sort((a, b) =>
          sort === 'deadline'
            ? (a.deadline || '9999').localeCompare(b.deadline || '9999')
            : sort === 'title'
            ? a.title.localeCompare(b.title)
            : Number(Boolean(b.featured)) - Number(Boolean(a.featured))
        ),
    [items, query, category, sort]
  );

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">YOUR NEXT BIG STEP</div>
          <h1>{heading}</h1>
          <p>{subheading}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {!savedOnly && (
            <Link href="/community" className="button button-secondary">
              <Globe size={14} /> Community Pool
            </Link>
          )}
          <span className="count-pill">{filtered.length} opportunities</span>
        </div>
      </div>

      <div className="search-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search roles, skills, organizations…"
            aria-label="Search opportunities"
          />
        </div>
        <div className="filter-control">
          <SlidersHorizontal size={16} />
          <select
            aria-label="Filter category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option>All opportunities</option>
            {Array.from(new Set(items.map((o) => o.category)))
              .sort()
              .map((c) => (
                <option key={c}>{c}</option>
              ))}
          </select>
        </div>
        <div className="filter-control sort-control">
          <ArrowUpDown size={16} />
          <select
            aria-label="Sort opportunities"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="recommended">Recommended</option>
            <option value="deadline">Deadline</option>
            <option value="title">Title A–Z</option>
          </select>
        </div>
      </div>

      {filtered.length ? (
        <div className="opportunity-grid">
          {filtered.map((o) => (
            <OpportunityCard key={o.id} opportunity={o} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <div className="empty-icon">
            <Filter />
          </div>
          <h3>No opportunities found</h3>
          <p>Try a different search or change your category filter.</p>
          <button
            className="button button-secondary"
            onClick={() => {
              setQuery('');
              setCategory('All opportunities');
            }}
          >
            Clear filters
          </button>
        </div>
      )}
    </>
  );
}
