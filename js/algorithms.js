/*
  SGPS — Thesis algorithms
  - Merge Sort: sorts service providers by rating, name, or jobs completed
  - Trie-Based Search: autocomplete suggestions on Find Services
  - Haversine distance: edge weights (metres) for the road graph
  - Dijkstra's Algorithm: shortest route on the subdivision road network
  Loaded first; the other scripts call these functions.
*/

// ── MERGE SORT ────────────────────────────────────────────────────────────
let cachedProviders = [];
let currentSortKey  = 'rating';

function mergeSort(arr, key){
  if(arr.length <= 1) return arr;
  const mid   = Math.floor(arr.length / 2);
  const left  = mergeSort(arr.slice(0, mid), key);
  const right = mergeSort(arr.slice(mid),    key);
  return merge(left, right, key);
}

function merge(left, right, key){
  const result = [];
  let i = 0, j = 0;
  while(i < left.length && j < right.length){
    let leftVal  = key === 'name' ? left[i].full_name.toLowerCase()  : parseFloat(left[i][key === 'rating' ? 'rating' : 'total_jobs']);
    let rightVal = key === 'name' ? right[j].full_name.toLowerCase() : parseFloat(right[j][key === 'rating' ? 'rating' : 'total_jobs']);
    if(key === 'name' ? leftVal <= rightVal : leftVal >= rightVal){
      result.push(left[i++]);
    } else {
      result.push(right[j++]);
    }
  }
  return result.concat(left.slice(i)).concat(right.slice(j));
}

function sortServices(key){
  currentSortKey = key;

  // Update active button styles
  ['rating','name','jobs'].forEach(k => {
    const btn = document.getElementById('sort-'+k);
    if(btn) btn.classList.toggle('btn-primary', k === key);
    if(btn) btn.classList.toggle('btn-outline', k !== key);
  });

  if(cachedProviders.length === 0){
    showToast('No providers loaded yet.');
    return;
  }

  const sorted = mergeSort([...cachedProviders], key);
  renderServiceCards(sorted);
  showToast('Sorted by ' + (key === 'rating' ? 'Rating' : key === 'name' ? 'Name' : 'Jobs Completed'));
}

// ── TRIE DATA STRUCTURE ───────────────────────────────────────────────────
class TrieNode {
  constructor(){
    this.children = {};
    this.isEnd    = false;
    this.data     = null;
  }
}

class Trie {
  constructor(){
    this.root = new TrieNode();
  }

  insert(word, data){
    let node = this.root;
    for(const char of word.toLowerCase()){
      if(!node.children[char]) node.children[char] = new TrieNode();
      node = node.children[char];
    }
    node.isEnd = true;
    node.data  = data;
  }

  search(prefix){
    let node = this.root;
    for(const char of prefix.toLowerCase()){
      if(!node.children[char]) return [];
      node = node.children[char];
    }
    const results = [];
    this._collect(node, prefix.toLowerCase(), results);
    return results;
  }

  _collect(node, prefix, results){
    if(results.length >= 6) return;
    if(node.isEnd) results.push({word: prefix, data: node.data});
    for(const char in node.children){
      this._collect(node.children[char], prefix + char, results);
    }
  }
}

let serviceTrie = new Trie();

function buildTrie(providers){
  serviceTrie = new Trie();
  providers.forEach(p => {
    serviceTrie.insert(p.full_name,  {type:'name',     label: p.full_name  + ' — ' + p.title,    value: p.full_name});
    serviceTrie.insert(p.title,      {type:'service',  label: p.title      + ' (Service)',        value: p.title});
    serviceTrie.insert(p.category,   {type:'category', label: p.category   + ' (Category)',       value: p.category});
  });
}

function trieSearch(query){
  const box = document.getElementById('trie-suggestions');
  if(!query || query.length < 1){ box.style.display = 'none'; return; }

  const results = serviceTrie.search(query);
  if(results.length === 0){ box.style.display = 'none'; return; }

  const seen = new Set();
  const unique = results.filter(r => {
    if(seen.has(r.data.label)) return false;
    seen.add(r.data.label);
    return true;
  });

  box.style.display = 'block';
  box.innerHTML = unique.map((r, i) => `
    <div class="trie-suggestion-item" data-index="${i}">
      <span class="trie-suggestion-type">${r.data.type === 'name' ? icon('user') + ' Name' : r.data.type === 'service' ? icon('tool') + ' Service' : icon('grid') + ' Category'}</span>
      <span>${escapeHTML(r.data.label)}</span>
    </div>`).join('');

  box.querySelectorAll('.trie-suggestion-item').forEach(item => item.addEventListener('mousedown', () => {
    const result = unique[Number(item.dataset.index)];
    if(result) selectTrieSuggestion(String(result.data.value || ''));
  }));
}

function selectTrieSuggestion(value){
  document.getElementById('service-search').value = value;
  document.getElementById('trie-suggestions').style.display = 'none';
  renderServices();
}

function hideTrieSuggestions(){
  setTimeout(() => {
    const box = document.getElementById('trie-suggestions');
    if(box) box.style.display = 'none';
  }, 150);
}

// ============================================================
// DISTANCE BETWEEN TWO COORDINATES
// Haversine Formula
// ============================================================

function calculateDistance(lat1, lng1, lat2, lng2) {

    const R = 6371000;

    const phi1 = lat1 * Math.PI / 180;
    const phi2 = lat2 * Math.PI / 180;

    const dPhi = (lat2 - lat1) * Math.PI / 180;
    const dLambda = (lng2 - lng1) * Math.PI / 180;

    const a =
        Math.sin(dPhi / 2) ** 2 +
        Math.cos(phi1) *
        Math.cos(phi2) *
        Math.sin(dLambda / 2) ** 2;

    const c =
        2 * Math.atan2(
            Math.sqrt(a),
            Math.sqrt(1 - a)
        );

    return Math.round(R * c);
}

// ── DIJKSTRA'S ALGORITHM ─────────────────────────────────────────────────
function dijkstra(start, end) {

    const distances = {};
    const previous = {};
    const visited = new Set();

    const adjacency = {};

    // Create graph structure
    MAP_NODES.forEach(([id]) => {

        distances[id] = Infinity;
        previous[id] = null;
        adjacency[id] = [];

    });


    // Build adjacency list
    MAP_EDGES.forEach(([from, to, weight]) => {

        if (
            adjacency[from] === undefined ||
            adjacency[to] === undefined
        ) {
            return;
        }

        adjacency[from].push({
            node: to,
            weight: weight
        });

        adjacency[to].push({
            node: from,
            weight: weight
        });

    });


    distances[start] = 0;


    while (true) {

        let current = null;
        let smallestDistance = Infinity;


        // Find closest unvisited node
        for (const node in distances) {

            const id = Number(node);

            if (
                !visited.has(id) &&
                distances[id] < smallestDistance
            ) {

                smallestDistance =
                    distances[id];

                current = id;

            }

        }


        if (current === null) {
            break;
        }


        if (current === end) {
            break;
        }


        visited.add(current);


        // Check neighbors
        adjacency[current].forEach(edge => {

            if (visited.has(edge.node)) {
                return;
            }


            const newDistance =
                distances[current] +
                edge.weight;


            if (
                newDistance <
                distances[edge.node]
            ) {

                distances[edge.node] =
                    newDistance;

                previous[edge.node] =
                    current;

            }

        });

    }


    // ========================================================
    // REBUILD PATH
    // ========================================================

    if (
        distances[end] === Infinity
    ) {

        return null;

    }


    const path = [];

    let current = end;


    while (current !== null) {

        path.unshift(current);

        current =
            previous[current];

    }


    if (path[0] !== start) {

        return null;

    }


    return {

        path: path,

        distance:
            Math.round(
                distances[end]
            ),

        // Number of nodes whose shortest distance was finalised.
        nodesVisited:
            visited.size

    };
}
