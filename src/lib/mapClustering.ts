import type {CommunityIssue} from './echoTypes';

export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface IssueCluster {
  id: string;
  lat: number;
  lng: number;
  issues: CommunityIssue[];
  unresolvedCount: number;
  resolvedCount: number;
  bounds: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  };
}

/**
 * Groups nearby issues in screen-pixel space so dots never overlap when zooming out.
 * Runs a merge pass on cluster centroids to guarantee clean visual separation.
 */
export function clusterIssuesByPixels(
  issues: CommunityIssue[],
  project: (lat: number, lng: number) => ProjectedPoint,
  radiusPx = 32,
): IssueCluster[] {
  if (issues.length === 0) return [];

  const radiusSq = radiusPx * radiusPx;
  const working: Array<{
    latSum: number;
    lngSum: number;
    x: number;
    y: number;
    issues: CommunityIssue[];
    unresolvedCount: number;
    resolvedCount: number;
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }> = [];

  for (const issue of issues) {
    const pt = project(issue.lat, issue.lng);
    let bestCluster: (typeof working)[number] | null = null;
    let bestDistSq = radiusSq;

    for (const cluster of working) {
      const dx = pt.x - cluster.x;
      const dy = pt.y - cluster.y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      bestCluster.issues.push(issue);
      bestCluster.latSum += issue.lat;
      bestCluster.lngSum += issue.lng;
      const count = bestCluster.issues.length;
      const center = project(bestCluster.latSum / count, bestCluster.lngSum / count);
      bestCluster.x = center.x;
      bestCluster.y = center.y;
      if (issue.status === 'unresolved') bestCluster.unresolvedCount += 1;
      else bestCluster.resolvedCount += 1;
      if (issue.lat < bestCluster.minLat) bestCluster.minLat = issue.lat;
      if (issue.lat > bestCluster.maxLat) bestCluster.maxLat = issue.lat;
      if (issue.lng < bestCluster.minLng) bestCluster.minLng = issue.lng;
      if (issue.lng > bestCluster.maxLng) bestCluster.maxLng = issue.lng;
    } else {
      working.push({
        latSum: issue.lat,
        lngSum: issue.lng,
        x: pt.x,
        y: pt.y,
        issues: [issue],
        unresolvedCount: issue.status === 'unresolved' ? 1 : 0,
        resolvedCount: issue.status === 'resolved' ? 1 : 0,
        minLat: issue.lat,
        maxLat: issue.lat,
        minLng: issue.lng,
        maxLng: issue.lng,
      });
    }
  }

  // Second pass: merge any neighboring centroids that drifted closer than radiusPx
  let merged = true;
  while (merged && working.length > 1) {
    merged = false;
    outer: for (let i = 0; i < working.length; i += 1) {
      for (let j = i + 1; j < working.length; j += 1) {
        const a = working[i];
        const b = working[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx * dx + dy * dy <= radiusSq) {
          a.issues.push(...b.issues);
          a.latSum += b.latSum;
          a.lngSum += b.lngSum;
          a.unresolvedCount += b.unresolvedCount;
          a.resolvedCount += b.resolvedCount;
          a.minLat = Math.min(a.minLat, b.minLat);
          a.maxLat = Math.max(a.maxLat, b.maxLat);
          a.minLng = Math.min(a.minLng, b.minLng);
          a.maxLng = Math.max(a.maxLng, b.maxLng);
          const count = a.issues.length;
          const center = project(a.latSum / count, a.lngSum / count);
          a.x = center.x;
          a.y = center.y;
          working.splice(j, 1);
          merged = true;
          break outer;
        }
      }
    }
  }

  return working.map((c) => {
    const count = c.issues.length;
    return {
      id: c.issues.map((i) => i.id).join(':'),
      lat: c.latSum / count,
      lng: c.lngSum / count,
      issues: c.issues,
      unresolvedCount: c.unresolvedCount,
      resolvedCount: c.resolvedCount,
      bounds: {
        minLat: c.minLat,
        maxLat: c.maxLat,
        minLng: c.minLng,
        maxLng: c.maxLng,
      },
    };
  });
}
