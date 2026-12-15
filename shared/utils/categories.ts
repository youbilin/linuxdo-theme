/* ==========================================================================
   Hierarchical Category & Subcategory/Level Helpers (Discourse / LINUX DO)
   - Groups top-level categories and their child subcategories (e.g. 开发调优 ->
     开发调优 Lv1, 开发调优 Lv2, 开发调优 Lv3).
   - When a parent category is selected, Discourse returns topics from ALL
     child levels ("不选等级默认所有"). When a child subcategory is selected,
     Discourse returns only topics in that exact level.
   ========================================================================== */

import type { LdCategory } from '../types/discourse';

export interface CategoryHierarchy {
  parents: LdCategory[];
  childrenByParent: Map<number, LdCategory[]>;
  parentOf: Map<number, LdCategory>;
}

export interface ActiveCategoryContext {
  activeCategory: LdCategory | null;
  parentCategory: LdCategory | null;
  subcategories: LdCategory[];
  isSubcategory: boolean;
}

function extractLevelNumber(name: string): number {
  const m = name.match(/\b(?:lv|level|l)\s*\.?\s*(\d+)\b/i);
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
}

export function groupCategoriesHierarchy(categories: readonly LdCategory[]): CategoryHierarchy {
  const byId = new Map<number, LdCategory>();
  for (const c of categories) byId.set(c.id, c);

  const parents: LdCategory[] = [];
  const childrenByParent = new Map<number, LdCategory[]>();
  const parentOf = new Map<number, LdCategory>();

  for (const c of categories) {
    if (c.parent_category_id === null || !byId.has(c.parent_category_id)) {
      parents.push(c);
    } else {
      const parent = byId.get(c.parent_category_id)!;
      parentOf.set(c.id, parent);
      const list = childrenByParent.get(parent.id);
      if (list) list.push(c);
      else childrenByParent.set(parent.id, [c]);
    }
  }

  for (const list of childrenByParent.values()) {
    list.sort((a, b) => {
      const la = extractLevelNumber(a.name);
      const lb = extractLevelNumber(b.name);
      if (la !== lb) return la - lb;
      return a.name.localeCompare(b.name, 'zh-Hans-CN');
    });
  }

  return { parents, childrenByParent, parentOf };
}

export function resolveActiveCategoryContext(
  activeCategoryId: number | null | undefined,
  hierarchy: CategoryHierarchy,
  categoryMap: Map<number, LdCategory>
): ActiveCategoryContext {
  if (!activeCategoryId) {
    return { activeCategory: null, parentCategory: null, subcategories: [], isSubcategory: false };
  }
  const active = categoryMap.get(activeCategoryId) || null;
  if (!active) {
    return { activeCategory: null, parentCategory: null, subcategories: [], isSubcategory: false };
  }
  const parent =
    active.parent_category_id !== null
      ? hierarchy.parentOf.get(active.id) || categoryMap.get(active.parent_category_id) || null
      : active;
  const subcategories = parent ? hierarchy.childrenByParent.get(parent.id) || [] : [];
  return {
    activeCategory: active,
    parentCategory: parent,
    subcategories,
    isSubcategory: active.parent_category_id !== null,
  };
}

/**
 * Formats a child subcategory label cleanly for compact pills/dropdowns by
 * stripping a redundant parent prefix (e.g. "开发调优, Lv1" -> "Lv1").
 */
export function formatSubcategoryLabel(sub: LdCategory, parent?: LdCategory | null): string {
  const raw = (sub.name || '').trim();
  if (!parent || !parent.name) return raw;
  const p = parent.name.trim();
  if (raw.startsWith(p) && raw.length > p.length) {
    const rest = raw.slice(p.length).replace(/^[\s,，·\-/:：]+/, '').trim();
    if (rest) return rest;
  }
  return raw;
}
