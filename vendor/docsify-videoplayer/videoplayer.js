(function() {
  // Debug logging flag - will be set during plugin initialization
  let debugLogging = false;
  
  // Helper function for conditional logging
  function debugLog(message) {
    if (debugLogging) {
      console.log(message);
    }
  }

  // Function to check if a URL is a video link based on its extension
  function isVideoLink(url, videoExtensions) {
    const ext = url.split('.').pop().toLowerCase();
    debugLog(`Checking if ${url} is a video link with extension ${ext}`);
    return videoExtensions.includes(ext);
  }

  // Function to create a video player element with an optional poster
  function createVideoPlayer(url, type, posterUrl) {
    debugLog(`Creating video player for URL: ${url}, Type: ${type}, Poster: ${posterUrl}`);
    const videoPlayer = document.createElement('video');
    videoPlayer.setAttribute('controls', '');
    videoPlayer.setAttribute('playsinline', '');
    videoPlayer.setAttribute('width', '100%');
    videoPlayer.setAttribute('height', 'auto');
    videoPlayer.style.maxWidth = '100%';

    if (posterUrl) {
      videoPlayer.setAttribute('poster', posterUrl);
    }

    const source = document.createElement('source');
    source.setAttribute('src', url);
    source.setAttribute('type', type);
    videoPlayer.appendChild(source);

    const fallbackText = document.createTextNode('Your browser does not support the video tag.');
    videoPlayer.appendChild(fallbackText);

    return videoPlayer;
  }

  // Function to resolve relative URLs for links based on the current document location
  function resolveRelativeUrl(url) {
    // If URL is already absolute, return as-is
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('//')) {
      debugLog(`URL is already absolute: ${url}`);
      return url;
    }
    
    // Get the base URL (without hash)
    const currentUrl = window.location.href;
    const hashIndex = currentUrl.indexOf('#');
    const baseUrl = hashIndex !== -1 ? currentUrl.substring(0, hashIndex) : currentUrl;
    
    // For Docsify routes, we need to consider the current route context
    let contextPath = '';
    if (hashIndex !== -1) {
      const route = currentUrl.substring(hashIndex + 1);
      // Extract the directory path from the current route
      if (route.startsWith('/') && route.includes('/')) {
        const routeParts = route.split('/');
        routeParts.pop(); // Remove the file part
        contextPath = routeParts.join('/');
        if (contextPath && !contextPath.endsWith('/')) {
          contextPath += '/';
        }
      }
    }
    
    // Handle different URL formats
    let resolvedUrl;
    if (url.startsWith('./')) {
      // Relative to current directory
      const cleanUrl = url.substring(2);
      resolvedUrl = new URL(contextPath + cleanUrl, baseUrl).href;
    } else if (url.startsWith('/')) {
      // Root-relative URL
      resolvedUrl = new URL(url.substring(1), baseUrl).href;
    } else {
      // Relative URL without ./
      resolvedUrl = new URL(contextPath + url, baseUrl).href;
    }
    
    debugLog(`Resolving relative URL: ${url} with context: ${contextPath} to ${resolvedUrl}`);
    return resolvedUrl;
  }

  // Function to replace custom markdown with video players
  function replaceCustomMarkdown(videoExtensions) {
    debugLog('Processing custom markdown for video players');
    const links = document.querySelectorAll('a');
    links.forEach(link => {
      const href = link.getAttribute('href');
      const img = link.querySelector('img');
      if (img) {
        const src = img.getAttribute('src');
        const alt = img.getAttribute('alt');
        debugLog(`Processing embedded video with poster: video URL: ${href}, poster URL: ${src}`);
        if (isVideoLink(href, videoExtensions)) {
          // Remove #/ prefix from href if present (same as regular video links)
          const cleanHref = href.replace('#/', '');
          const videoPlayer = createVideoPlayer(resolveRelativeUrl(cleanHref), `video/${cleanHref.split('.').pop().toLowerCase()}`, resolveRelativeUrl(src));
          link.parentNode.replaceChild(videoPlayer, link);
        }
      }
    });
  }

  // Function to replace video links and images with video players
  function replaceVideoLinksAndImages(videoExtensions, parseGithubLinks) {
    debugLog('Processing video links and images');
    
    // First, process custom markdown syntax (links with images) to avoid conflicts
    replaceCustomMarkdown(videoExtensions);
    
    // Process anchor tags (but skip those that have already been processed)
    const links = document.querySelectorAll('a[href]');
    links.forEach(link => {
      // Skip if this link contains an image (already processed by replaceCustomMarkdown)
      if (link.querySelector('img')) {
        debugLog(`Skipping anchor link with embedded image: ${link.getAttribute('href')}`);
        return;
      }
      
      let url = link.getAttribute('href');
      debugLog(`Processing anchor link: ${url}`);
      if (parseGithubLinks && url.includes('github.com') && url.includes('assets')) {
        // Assume GitHub asset links are videos
        url = resolveRelativeUrl(url.replace('#/', ''));
        const videoPlayer = createVideoPlayer(url, 'video/mp4');
        link.parentNode.replaceChild(videoPlayer, link);
      } else if (isVideoLink(url, videoExtensions)) {
        url = resolveRelativeUrl(url.replace('#/', ''));
        const videoPlayer = createVideoPlayer(url, `video/${url.split('.').pop().toLowerCase()}`);
        link.parentNode.replaceChild(videoPlayer, link);
      }
    });

    // Process image tags
    const images = document.querySelectorAll('img');
    images.forEach(img => {
      let url = img.getAttribute('src');
      debugLog(`Processing img tag with src: ${url}`);
      if (isVideoLink(url, videoExtensions)) {
        const videoPlayer = createVideoPlayer(resolveRelativeUrl(url), `video/${url.split('.').pop().toLowerCase()}`);
        img.parentNode.replaceChild(videoPlayer, img);
      }
    });
    
    // Custom markdown processing is now done first in replaceVideoLinksAndImages
  }

  // Docsify plugin integration
  function initDocsifyVideoPlayerPlugin(hook, vm) {
    const defaultVideoExtensions = ['mp4', 'webm', 'ogg', 'avi', 'mkv'];
    const userVideoExtensions = vm.config.videoExtensions || [];
    const videoExtensions = defaultVideoExtensions.concat(userVideoExtensions);
    const parseGithubLinks = vm.config.parseGithubLinks !== false;
    
    // Set debug logging flag from configuration (default: false)
    debugLogging = vm.config.videoPlayerDebug || false;

    hook.doneEach(() => {
      debugLog('Docsify hook doneEach triggered');
      replaceVideoLinksAndImages(videoExtensions, parseGithubLinks);
    });
  }

  // Register the plugin with Docsify
  window.$docsify = window.$docsify || {};
  window.$docsify.plugins = (window.$docsify.plugins || []).concat(initDocsifyVideoPlayerPlugin);
})();
