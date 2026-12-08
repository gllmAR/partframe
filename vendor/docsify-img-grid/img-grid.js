(function () {
    const DEFAULT_COLUMNS = 3;

    /**
     * Builds a flex-based image grid container from an array of <img> elements.
     * Preserves any parent <a> anchor wrapping each image.
     *
     * @param {HTMLImageElement[]} images  - Array of img elements to place in the grid.
     * @param {number}             columns - Number of columns for the grid layout.
     * @returns {HTMLDivElement} The assembled grid container.
     */
    function createImageGrid(images, columns = DEFAULT_COLUMNS) {
        const gridContainer = document.createElement('div');
        gridContainer.className = 'img-grid';
        gridContainer.style.cssText = `
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            justify-content: center;
            margin: 1rem 0;
        `;

        images.forEach(img => {
            const wrapper = document.createElement('div');
            wrapper.className = 'img-grid-item';
            wrapper.style.cssText = `
                flex: 0 1 calc(${100 / columns}% - 10px);
                min-width: 200px;
            `;
            
            // Check if image is wrapped in an anchor
            const parentAnchor = img.closest('a');
            if (parentAnchor) {
                const anchorClone = parentAnchor.cloneNode(false);
                const imgClone = img.cloneNode(true);
                imgClone.style.cssText = `
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                `;
                anchorClone.appendChild(imgClone);
                wrapper.appendChild(anchorClone);
            } else {
                const clone = img.cloneNode(true);
                clone.style.cssText = `
                    width: 100%;
                    height: 100%;
                    object-fit: cover;
                `;
                wrapper.appendChild(clone);
            }
            
            gridContainer.appendChild(wrapper);
        });

        return gridContainer;
    }

    /**
     * Scans rendered HTML for <ul> lists whose every <li> contains only an <img>,
     * then replaces qualifying lists with an image grid.
     *
     * Column count auto-selection rules (overridden by data-columns attribute):
     *   - 2 images  → 2 columns  (side by side)
     *   - 4 images  → 2 columns  (2×2 quadrant layout)
     *   - otherwise → DEFAULT_COLUMNS (3)
     *
     * Minimum list length to trigger grid conversion: 2 items.
     *
     * @param {string} content - HTML string produced by Docsify's markdown renderer.
     * @returns {string} Transformed HTML string.
     */
    function processImageLists(content) {
        const container = document.createElement('div');
        container.innerHTML = content;

        const lists = container.getElementsByTagName('ul');
        Array.from(lists).forEach(list => {
            const images = Array.from(list.getElementsByTagName('img'));
            
            if (images.length >= 2 && images.length === list.children.length) {
                let columns;
                if (list.getAttribute('data-columns')) {
                    columns = parseInt(list.getAttribute('data-columns'));
                } else if (images.length === 2 || images.length === 4) {
                    columns = 2;
                } else {
                    columns = DEFAULT_COLUMNS;
                }
                const grid = createImageGrid(images, columns);
                list.parentNode.replaceChild(grid, list);
            }
        });

        return container.innerHTML;
    }

    window.$docsify = window.$docsify || {};
    window.$docsify.plugins = (window.$docsify.plugins || []).concat(hook => {
        hook.afterEach((html, next) => {
            next(processImageLists(html));
        });
    });
})();