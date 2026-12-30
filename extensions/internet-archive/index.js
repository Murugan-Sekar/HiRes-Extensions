// Internet Archive source.
//
// Limited to collections whose recordings are shared with permission: etree
// (artists who allow taping and trading) and netlabels (openly licensed).
// Stream-only, access-restricted and private files are never returned.

var BASE = 'https://archive.org';
var COLLECTIONS = ['etree', 'netlabels'];
var settings = {};

function asList(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function text(value) {
  return asList(value).join(', ');
}

function getJSON(url) {
  var res = http.get(url, { Accept: 'application/json' });
  if (!res || res.error) {
    throw new Error('Internet Archive request failed: ' + (res ? res.error : 'no response'));
  }
  if (!res.ok) throw new Error('Internet Archive returned HTTP ' + res.statusCode);
  return JSON.parse(res.body);
}

// Keep words and numbers of any language; drop Lucene query syntax.
function cleanQuery(query) {
  return String(query || '')
    .replace(/[+\-&|!(){}\[\]^"~*?:\\\/<>=]/g, ' ')
    .replace(/\b(AND|OR|NOT|TO)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function coverUrl(identifier) {
  return BASE + '/services/img/' + encodeURIComponent(identifier);
}

function searchItems(query, limit) {
  var words = cleanQuery(query);
  if (!words) return [];

  var hiresOnly = settings.hires_only === true || settings.hires_only === 'true';
  var q = [
    '(' + words.split(' ').join(' AND ') + ')',
    'collection:(' + COLLECTIONS.join(' OR ') + ')',
    'format:' + (hiresOnly ? '"24bit Flac"' : '(Flac OR "24bit Flac")'),
    'NOT collection:stream_only',
    'NOT access-restricted-item:true'
  ].join(' AND ');

  var fields = ['identifier', 'title', 'creator', 'date']
    .map(function (f) { return '&fl%5B%5D=' + f; })
    .join('');
  var data = getJSON(
    BASE + '/advancedsearch.php?q=' + encodeURIComponent(q) + fields +
    '&sort%5B%5D=' + encodeURIComponent('downloads desc') +
    '&rows=' + limit + '&page=1&output=json'
  );
  return (data.response && data.response.docs) || [];
}

function durationMs(length) {
  var parts = String(length || '0').split(':');
  var seconds = 0;
  for (var i = 0; i < parts.length; i++) seconds = seconds * 60 + (parseFloat(parts[i]) || 0);
  return Math.round(seconds * 1000);
}

function loadItem(identifier) {
  var data = getJSON(BASE + '/metadata/' + encodeURIComponent(identifier));
  var meta = data.metadata;
  if (!meta) throw new Error('Recording not found: ' + identifier);

  var collections = asList(meta.collection);
  var allowed = COLLECTIONS.some(function (c) { return collections.indexOf(c) >= 0; });
  var restricted = collections.indexOf('stream_only') >= 0 ||
    String(meta['access-restricted-item']) === 'true';
  if (!allowed || restricted) {
    throw new Error('This recording is not available for download from Internet Archive');
  }

  // When a recording has both 16-bit and 24-bit copies, keep only the better one.
  var available = (data.files || []).filter(function (f) { return String(f.private) !== 'true'; });
  var files = available.filter(function (f) { return f.format === '24bit Flac'; });
  if (!files.length) files = available.filter(function (f) { return f.format === 'Flac'; });
  if (!files.length) throw new Error('No FLAC files in this recording');

  files.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  return { identifier: identifier, meta: meta, files: files };
}

function toTrack(item, file, index) {
  var artist = text(item.meta.creator) || text(file.creator) || 'Unknown artist';
  return {
    // The file name is encoded so the ID always holds exactly one slash.
    id: item.identifier + '/' + encodeURIComponent(file.name),
    name: text(file.title) || file.name.replace(/^.*\//, '').replace(/\.flac$/i, ''),
    artists: artist,
    album_name: text(item.meta.title) || item.identifier,
    album_artist: artist,
    duration_ms: durationMs(file.length),
    cover_url: coverUrl(item.identifier),
    images: coverUrl(item.identifier),
    release_date: text(item.meta.date).slice(0, 10),
    track_number: index + 1,
    disc_number: 1
  };
}

function findTrack(trackId) {
  var slash = String(trackId).indexOf('/');
  if (slash < 1) throw new Error('Not an Internet Archive track: ' + trackId);
  var item = loadItem(trackId.slice(0, slash));
  var name = decodeURIComponent(trackId.slice(slash + 1));
  for (var i = 0; i < item.files.length; i++) {
    if (item.files[i].name === name) {
      return { item: item, file: item.files[i], track: toTrack(item, item.files[i], i) };
    }
  }
  throw new Error('Track not found in recording: ' + name);
}

function fileUrl(found) {
  return BASE + '/download/' + encodeURIComponent(found.item.identifier) + '/' +
    found.file.name.split('/').map(encodeURIComponent).join('/');
}

function bitDepth(file) {
  // The archive does not say how deep plain "Flac" files are, so report unknown (0).
  return file.format === '24bit Flac' ? 24 : 0;
}

function getAlbum(albumId) {
  var item = loadItem(albumId);
  var tracks = item.files.map(function (f, i) { return toTrack(item, f, i); });
  return {
    id: albumId,
    name: tracks[0].album_name,
    artists: tracks[0].artists,
    cover_url: coverUrl(albumId),
    release_date: tracks[0].release_date,
    total_tracks: tracks.length,
    album_type: 'album',
    tracks: tracks
  };
}

registerExtension({
  initialize: function (config) {
    settings = config || {};
    return true;
  },

  // Recordings are shown as albums; opening one lists its tracks.
  customSearch: function (query) {
    return searchItems(query, 25).map(function (doc) {
      return {
        id: doc.identifier,
        name: text(doc.title) || doc.identifier,
        artists: text(doc.creator) || 'Unknown artist',
        album_name: text(doc.title) || doc.identifier,
        duration_ms: 0,
        cover_url: coverUrl(doc.identifier),
        images: coverUrl(doc.identifier),
        release_date: text(doc.date).slice(0, 10),
        item_type: 'album',
        album_type: 'album'
      };
    });
  },

  // The app also uses this to fill in tags for other sources' tracks. Concert
  // recordings would be wrong matches there, so it returns nothing.
  searchTracks: function () {
    return { tracks: [], total: 0 };
  },

  getAlbum: getAlbum,

  getTrack: function (trackId) {
    return findTrack(trackId).track;
  },

  handleUrl: function (url) {
    var match = /archive\.org\/details\/([^\/?#]+)/i.exec(url);
    if (!match) return null;
    var album = getAlbum(decodeURIComponent(match[1]));
    return { type: 'album', album: album, name: album.name, cover_url: album.cover_url };
  },

  // Never offer a concert recording in place of another source's track.
  checkAvailability: function () {
    return { available: false, reason: 'Search Internet Archive directly' };
  },

  // For players that stream instead of downloading.
  getDownloadUrl: function (trackId) {
    var found = findTrack(trackId);
    return { url: fileUrl(found), format: 'flac', bit_depth: bitDepth(found.file) };
  },

  download: function (trackId, quality, outputPath, onProgress) {
    var found;
    try {
      found = findTrack(trackId);
    } catch (e) {
      return { success: false, error_message: String(e.message || e), error_type: 'not_found' };
    }

    var last = -1;
    var result = file.download(fileUrl(found), outputPath, {
      onProgress: function (written, total) {
        var percent = Math.floor((written / total) * 100);
        if (percent !== last) {
          last = percent;
          onProgress(percent);
        }
      }
    });
    if (!result.success) {
      return { success: false, error_message: result.error, error_type: 'network' };
    }

    return {
      success: true,
      file_path: result.path,
      bit_depth: bitDepth(found.file),
      title: found.track.name,
      artist: found.track.artists,
      album: found.track.album_name,
      album_artist: found.track.album_artist,
      track_number: found.track.track_number,
      disc_number: 1,
      release_date: found.track.release_date,
      cover_url: found.track.cover_url
    };
  },

  cleanup: function () {
    return true;
  }
});
