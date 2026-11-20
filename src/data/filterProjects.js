export function filterProjects(items, category) {
  if (category === 'all') return items;
  if (category === 'dev') return items.filter((project) => project.status === 'development');
  return items.filter((project) => project.category === category);
}
