// Saved geographies (#477): query areas a user keeps in their Interline
// account, as user assets (./user-asset.ts) of this kind. The server routes in
// server/api/iwa/geographies read and write them.

import { isPolygonal, mergePolygons, polygonBbox, type PolygonalGeometry, type QueryPolygon } from './geom'
import { suggestUploadName, uploadFeatureCollection, type ProcessedUpload } from './geography-upload'
import { bboxMetadata, type UserAssetMetadata, type UserAssetSummary } from './user-asset'

export const SAVED_GEOGRAPHY_KIND = 'geography'

// - upload: an uploaded GeoJSON file's chosen features, kept as GeoJSON
// - admin_boundary: a set of census geographies, kept as references
export type SavedGeographySource = 'upload' | 'admin_boundary'

export interface SavedGeographyMetadata extends UserAssetMetadata {
  source: SavedGeographySource
  // [west, south, east, north], as GeoJSON's bbox
  bbox?: [number, number, number, number]
  feature_count?: number
  // For an upload, the file it came from
  filename?: string
  // For an admin_boundary set, the census dataset its geographies are from
  dataset?: string
}

// A saved geography as listed, without its content
export type SavedGeography = UserAssetSummary<SavedGeographyMetadata>

// The census geographies of an admin_boundary geography. Their integer ids
// are what a query uses; the geoids check that the ids still name the same
// places, as ids aren't stable across census data loads.
export interface AdminBoundaryDocument {
  type: 'admin_boundaries'
  dataset: string
  geographies: { id: number, geoid: string, name: string, layer: string }[]
}

export type UploadDocument = GeoJSON.FeatureCollection<PolygonalGeometry>

export type SavedGeographyContent = UploadDocument | AdminBoundaryDocument

export interface SavedGeographyWithContent extends SavedGeography {
  content: SavedGeographyContent
}

export interface SavedGeographyCreate {
  name: string
  metadata: SavedGeographyMetadata
  content: SavedGeographyContent
}

// What the save modal saves, with the name it suggests and a description
export interface SaveGeographyRequest {
  defaultName: string
  summary: string
  geography: Omit<SavedGeographyCreate, 'name'>
}

export interface SavedGeographyUpdate {
  name?: string
  metadata?: SavedGeographyMetadata
}

export function isAdminBoundaryDocument (content: unknown): content is AdminBoundaryDocument {
  const c = content as AdminBoundaryDocument | undefined
  return c?.type === 'admin_boundaries' && typeof c.dataset === 'string' && Array.isArray(c.geographies)
}

export function isUploadDocument (content: unknown): content is UploadDocument {
  const c = content as UploadDocument | undefined
  return c?.type === 'FeatureCollection' && Array.isArray(c.features)
}

// An uploaded geography's polygons, as one query area
export function uploadDocumentPolygon (content: UploadDocument): QueryPolygon {
  return mergePolygons(content.features.map(f => f.geometry).filter(isPolygonal))
}

// What saving an uploaded file's chosen features saves
export function uploadSaveRequest (filename: string, result: ProcessedUpload): SaveGeographyRequest {
  const { features, polygon, vertexCount } = result
  return {
    defaultName: suggestUploadName(filename, features),
    summary: `${features.length} ${features.length === 1 ? 'feature' : 'features'} from ${filename}, with ${vertexCount.toLocaleString()} points.`,
    geography: {
      metadata: { source: 'upload', bbox: bboxMetadata(polygonBbox(polygon)), feature_count: features.length, filename },
      content: uploadFeatureCollection(features),
    },
  }
}
