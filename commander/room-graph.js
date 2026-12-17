'use strict';

// Snapshot structural links only: closed unlocked doors do not remove edges.
// Geometry/door operation belongs to navigation, not this unweighted graph.
(function (root) {
  function createRoomGraph(rooms) {
    if (!Array.isArray(rooms)) throw new TypeError('rooms must be an array');
    const links = new Map();
    const validId = id => Number.isSafeInteger(id) && id >= 0;
    for (const room of rooms) {
      if (!room || !validId(room.id) || links.has(room.id) || !Array.isArray(room.links)) {
        throw new TypeError('invalid or duplicate room');
      }
      links.set(room.id, [...new Set(room.links)]);
    }
    for (const neighbors of links.values()) {
      if (neighbors.some(id => !validId(id) || !links.has(id))) {
        throw new TypeError('link references an invalid room');
      }
      neighbors.sort((a, b) => a - b);
    }

    function traverse(from, maxDistance = Infinity) {
      const distances = new Map(), parents = new Map(), queue = [];
      if (!links.has(from)) return { distances, parents, queue };
      distances.set(from, 0);
      queue.push(from);
      for (let head = 0; head < queue.length; head++) {
        const room = queue[head], distance = distances.get(room);
        if (distance >= maxDistance) continue;
        for (const next of links.get(room)) {
          if (distances.has(next)) continue;
          distances.set(next, distance + 1);
          parents.set(next, room);
          queue.push(next);
        }
      }
      return { distances, parents, queue };
    }

    return Object.freeze({
      getNeighbors(roomId) { return [...(links.get(roomId) || [])]; },
      findPath(from, to) {
        if (!links.has(to)) return null;
        const { distances, parents } = traverse(from);
        if (!distances.has(to)) return null;
        const path = [to];
        while (path[path.length - 1] !== from) path.push(parents.get(path[path.length - 1]));
        return path.reverse();
      },
      getDistance(from, to) { return traverse(from).distances.get(to) ?? null; },
      getRoomsWithinRadius(center, radius) {
        if (!Number.isSafeInteger(radius) || radius < 0) {
          throw new RangeError('radius must be a nonnegative safe integer');
        }
        return traverse(center, radius).queue;
      }
    });
  }

  if (typeof module === 'object' && module.exports) module.exports = { createRoomGraph };
  else root.BlindSpotRoomGraph = Object.freeze({ createRoomGraph });
})(globalThis);
