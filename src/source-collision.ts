import type {Object3D,Vector3,Quaternion} from 'three';

/** Intact authored surface associated with a detachable source piece. Captured
 * once before any movement, then removed/restored in the character's query
 * world without rebuilding the full city triangle mesh. */
export interface RemovableSourceCollision {
  mesh:Object3D;
  isIntact:()=>boolean;
}

/** Actual solver oriented debris boxes. Stable IDs allow the character query
 * world's fixed query proxies to move without recreating colliders per frame. */
export interface DynamicSourceDebris {
  id:string;
  position:Vector3;
  rotation:Quaternion;
  half:Vector3;
}
