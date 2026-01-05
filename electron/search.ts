import axios from 'axios';

export interface TorrentResult {
    title: string;
    magnet: string;
    seeders: number;
    leechers: number;
    size: string;
}

export async function searchTPB(query: string): Promise<TorrentResult[]> {
    try {
        // APIBay usually handles queries as-is.
        const url = `https://apibay.org/q.php?q=${encodeURIComponent(query)}`;
        console.log(`Searching APIBay: ${url}`);

        const response = await axios.get(url);

        // APIBay returns a JSON array
        const data = response.data;

        if (!Array.isArray(data)) {
            console.error('Unexpected response format from APIBay');
            return [];
        }

        // Check if APIBay returned "No results returned" (it sometimes returns an array with one specific object)
        if (data.length === 1 && data[0].name === 'No results returned' && data[0].id === '0') {
            return [];
        }

        const results: TorrentResult[] = data.map((item: any) => {
            // Construct magnet link
            // APIBay returns info_hash.
            // Magnet format: magnet:?xt=urn:btih:<hash>&dn=<name>
            // Additional trackers can be added but minimal is hash and name.
            const magnet = `magnet:?xt=urn:btih:${item.info_hash}&dn=${encodeURIComponent(item.name)}`;

            return {
                title: item.name,
                magnet: magnet,
                seeders: parseInt(item.seeders) || 0,
                leechers: parseInt(item.leechers) || 0,
                size: formatBytes(parseInt(item.size)) // We need to handle size formatting if it comes as bytes
            };
        });

        // Filter out items with no seeders if desired, but for now we keep them to match original behavior logic mostly
        // The original scraper parsed 'Size <str>', APIBay gives bytes. We need a helper for bytes to string if we want to match '1.2 GB' format.
        // Let's add the helper function inside this file or nearby.

        return results;

    } catch (error: any) {
        console.error('Error searching APIBay:', error.message);
        return [];
    }
}

function formatBytes(bytes: number, decimals = 2) {
    if (!+bytes) return '0 Bytes';

    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB', 'ZiB', 'YiB'];

    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
}
