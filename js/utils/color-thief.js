
/**
 * Obtiene los colores dominantes de una imagen
 * @param {HTMLImageElement|string} image - img element o URL
 * @param {number} count - nº de colores (2–5 recomendado)
 * @returns {Promise<Array<[number,number,number]>>}
 */
function getDominantColors(image, count = 3) {
    const colorThief = new ColorThief();

    return new Promise((resolve, reject) => {
        const src = typeof image === 'string'
            ? image
            : (image?.currentSrc || image?.src);

        if (!src) return reject(new Error('Imagen inválida'));

        const img = new Image();
        img.crossOrigin = 'anonymous';

        const process = () => {
            try {
                const palette = colorThief.getPalette(img, count);
                resolve(palette);
            } catch (err) {
                reject(err);
            }
        };

        img.onload = () => {
            // Evita procesar frames vacíos en imágenes animadas/parciales
            if (img.naturalWidth === 0) {
                return reject(new Error('Imagen sin dimensiones'));
            }
            process();
        };

        img.onerror = (err) => reject(err);

        // Pequeño cache-bust solo si ya falló antes sin CORS, o usa URL limpia
        img.src = src;
    });
}

function rgbToRgba(rgb, alpha = 1) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}


export { getDominantColors , rgbToRgba };