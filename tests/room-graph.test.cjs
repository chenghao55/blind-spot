'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRoomGraph } = require('../commander/room-graph.js');

function fixture() {
  return [
    { id: 0, links: [1] }, { id: 1, links: [3, 2, 0] },
    { id: 2, links: [1] }, { id: 3, links: [4, 1] },
    { id: 4, links: [3] }, { id: 5, links: [] }
  ];
}

test('BFS paths, edge distances and graph radii on irregular/disconnected topology', () => {
  const graph = createRoomGraph(fixture());
  assert.deepEqual(graph.getNeighbors(1), [0, 2, 3]);
  assert.deepEqual(graph.findPath(0, 4), [0, 1, 3, 4]);
  assert.equal(graph.getDistance(0, 4), 3);
  assert.deepEqual(graph.getRoomsWithinRadius(1, 0), [1]);
  assert.deepEqual(graph.getRoomsWithinRadius(1, 1), [1, 0, 2, 3]);
  assert.deepEqual(graph.getRoomsWithinRadius(1, 2), [1, 0, 2, 3, 4]);
  assert.equal(graph.getDistance(4, 5), null, 'adjacent numeric IDs do not imply an edge');
  assert.equal(graph.findPath(0, 5), null);
});

test('same room, unknown IDs, empty graph and invalid radii have explicit outcomes', () => {
  const graph = createRoomGraph(fixture());
  assert.deepEqual(graph.findPath(5, 5), [5]);
  assert.equal(graph.getDistance(5, 5), 0);
  for (const id of [-1, 6, '1', NaN, undefined]) {
    assert.deepEqual(graph.getNeighbors(id), []);
    assert.equal(graph.findPath(id, 0), null);
    assert.equal(graph.findPath(0, id), null);
    assert.equal(graph.getDistance(0, id), null);
    assert.deepEqual(graph.getRoomsWithinRadius(id, 1), []);
  }
  for (const radius of [-1, .5, Infinity, NaN, '1', Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => graph.getRoomsWithinRadius(1, radius), RangeError);
  }
  assert.equal(createRoomGraph([]).findPath(0, 0), null);
});

test('snapshot copies inputs and query arrays; rebuild reflects topology changes', () => {
  const rooms = fixture(), graph = createRoomGraph(rooms);
  rooms[0].links.length = 0;
  rooms[1].id = 99;
  graph.getNeighbors(1).length = 0;
  graph.findPath(0, 4).length = 0;
  graph.getRoomsWithinRadius(1, 2).length = 0;
  assert.equal(graph.getDistance(0, 4), 3);
  assert.deepEqual(graph.getNeighbors(1), [0, 2, 3]);
  const changed = fixture(); changed[0].links = [];
  assert.equal(createRoomGraph(changed).findPath(0, 4), null);
});

test('directed edges, cycles, duplicates and stable shortest-path tie handling', () => {
  const graph = createRoomGraph([
    { id: 0, links: [2, 1, 1, 0] }, { id: 1, links: [3] },
    { id: 2, links: [3] }, { id: 3, links: [1] }
  ]);
  assert.deepEqual(graph.findPath(0, 3), [0, 1, 3]);
  assert.equal(graph.findPath(3, 0), null);
  assert.deepEqual(graph.getNeighbors(0), [0, 1, 2]);
  assert.deepEqual(graph.getRoomsWithinRadius(0, 100), [0, 1, 2, 3]);
});

test('malformed topology fails construction rather than inventing or ignoring edges', () => {
  for (const rooms of [null, {}, [null], [{ id: 0 }], [{ id: '0', links: [] }],
    [{ id: -1, links: [] }], [{ id: 0, links: [1] }],
    [{ id: 0, links: [] }, { id: 0, links: [] }]]) {
    assert.throws(() => createRoomGraph(rooms), TypeError);
  }
});
