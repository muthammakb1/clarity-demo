/* =====================================================================
 * Web Visualizer : landing page + upload popup (jQuery)
 *
 * - Click on the Interior / Exterior wall card opens the upload popup
 * - Upload : drag & drop or browse, validated before it is accepted
 * - Templates : room pills switch the template list, a click selects one
 *
 * When an image is chosen (uploaded or template) the jQuery event
 * "webvisualizer:imageselected" is triggered on .visualizer-page
 * (see selectImage below). The next step of the visualiser listens with:
 *   $(document).on('webvisualizer:imageselected', function (event, detail) { ... });
 *
 * Needs jQuery on the page (loaded before this clientlib).
 * Uses let (ES2015) : the clientlib minifier must accept ES2015 (see jsProcessor in clientlibs/.content.xml).
 * ===================================================================== */
(function ($) {
    'use strict';

    /* ---------------------------------------------------------------
     * START : Settings
     * --------------------------------------------------------------- */
    let SETTINGS = {
        maxFileSizeMB: 3,
        allowedMimeTypes: ['image/png', 'image/jpeg'],
        allowedExtensions: ['png', 'jpg', 'jpeg'],

        // The loader appears only if the upload takes longer than this (no flicker on fast uploads)
        loaderDelayMs: 200,

        // TEMPORARY : fake upload time so the loader can be seen until the real upload API
        // is connected in uploadImage(). Set to 0 / remove when the API is connected.
        simulatedUploadMs: 1000
    };
    /* END : Settings */


    /* ---------------------------------------------------------------
     * START : Error / success messages (edit the text here)
     * {maxSize} and {fileName} are filled in automatically.
     * --------------------------------------------------------------- */
    let MESSAGES = {
        noFile: 'Please choose an image to upload.',
        multipleFiles: 'Please upload one image at a time.',
        emptyFile: 'This file is empty. Please choose another image.',
        invalidType: 'Only PNG and JPEG images can be uploaded.',
        tooLarge: 'This image is larger than {maxSize}MB. Please choose a smaller image.',
        corruptFile: 'This image could not be opened. It may be damaged, please try another one.',
        readError: 'We could not read this file. Please try again.',
        uploadError: 'Upload failed. Please check your connection and try again.',
        success: '{fileName} uploaded.'
    };
    /* END : Error / success messages */


    /* ---------------------------------------------------------------
     * START : File validation
     * Each check returns / rejects with a MESSAGES key.
     * --------------------------------------------------------------- */
    function getExtension(fileName) {
        let dot = fileName.lastIndexOf('.');
        return dot === -1 ? '' : fileName.slice(dot + 1).toLowerCase();
    }

    // One file only
    function checkFileList(files) {
        if (!files || files.length === 0) {
            return 'noFile';
        }
        if (files.length > 1) {
            return 'multipleFiles';
        }
        return null;
    }

    // Empty / type (MIME + extension) / size
    function checkFile(file) {
        if (file.size === 0) {
            return 'emptyFile';
        }
        // Some browsers leave file.type empty : then the extension + file signature decide
        let mimeOk = file.type === '' || $.inArray(file.type, SETTINGS.allowedMimeTypes) !== -1;
        let extensionOk = $.inArray(getExtension(file.name), SETTINGS.allowedExtensions) !== -1;
        if (!mimeOk || !extensionOk) {
            return 'invalidType';
        }
        if (file.size > SETTINGS.maxFileSizeMB * 1024 * 1024) {
            return 'tooLarge';
        }
        return null;
    }

    // FileReader has no jQuery equivalent
    function readBytes(blob) {
        return new Promise(function (resolve, reject) {
            let reader = new FileReader();
            reader.onload = function () {
                resolve(new Uint8Array(reader.result));
            };
            reader.onerror = function () {
                reject('readError');
            };
            reader.readAsArrayBuffer(blob);
        });
    }

    // Real PNG / JPEG content, not just a renamed file : PNG starts 89 50 4E 47, JPEG starts FF D8 FF
    function checkSignature(file) {
        return readBytes(file.slice(0, 4)).then(function (b) {
            let isPng = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47;
            let isJpeg = b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF;
            if (!isPng && !isJpeg) {
                return Promise.reject('invalidType');
            }
        });
    }

    // The browser can actually open the image (not damaged)
    function checkImageOpens(url) {
        return new Promise(function (resolve, reject) {
            $('<img>')
                .on('load', function () {
                    resolve();
                })
                .on('error', function () {
                    reject('corruptFile');
                })
                .attr('src', url);
        });
    }
    /* END : File validation */


    /* ---------------------------------------------------------------
     * START : Upload (connect the real upload API here)
     * Must return a Promise : resolve = uploaded, reject = MESSAGES.uploadError is shown.
     * e.g. let data = new FormData();
     *      data.append('image', file);
     *      return Promise.resolve($.ajax({
     *          url: UPLOAD_URL, type: 'POST', data: data, processData: false, contentType: false
     *      }));
     * --------------------------------------------------------------- */
    function uploadImage(file) {
        return new Promise(function (resolve) {
            setTimeout(resolve, SETTINGS.simulatedUploadMs);
        });
    }
    /* END : Upload */


    function formatMessage(key, fileName) {
        return (MESSAGES[key] || MESSAGES.uploadError)
            .replace('{maxSize}', SETTINGS.maxFileSizeMB)
            .replace('{fileName}', fileName || '');
    }

    // Marks one button of a set as active (aria-pressed drives the active styles)
    function setPressed($buttons, activeButton) {
        $buttons.each(function () {
            $(this).attr('aria-pressed', this === activeButton ? 'true' : 'false');
        });
    }


    /* ---------------------------------------------------------------
     * START : Visualiser (one per .visualizer-page)
     * --------------------------------------------------------------- */
    function initVisualizer($page, index) {
        let $popup = $page.find('.upload-popup');
        let popup = $popup[0];

        // showModal / close are native <dialog> methods (no jQuery equivalent)
        if (!popup || typeof popup.showModal !== 'function' || $page.attr('data-wv-ready')) {
            return;
        }
        $page.attr('data-wv-ready', 'true');

        let $title = $popup.find('.upload-popup-title');
        let $wallTabs = $popup.find('.wall-tab');
        let $groups = $popup.find('.template-group');
        let $dropzone = $popup.find('.upload-dropzone');
        let $input = $popup.find('.upload-input');
        let $loader = $popup.find('.upload-loader');
        let $message = $popup.find('.upload-message');
        let $html = $('html');

        let currentWall = 'interior';
        let busy = false;
        let loaderTimer = null;
        let uploadedUrl = null;

        $title.attr('id', 'wv-upload-title-' + index);
        $popup.attr('aria-labelledby', 'wv-upload-title-' + index);


        /* ----- START : Open / close popup ----- */
        function openPopup(wall) {
            setWall(wall);
            clearMessage();
            popup.showModal();
            $html.addClass('wv-popup-open');
        }

        function closePopup() {
            popup.close();
            $html.removeClass('wv-popup-open');
        }

        $page.on('click', '.wall-select[data-wall]', function (event) {
            event.preventDefault();
            openPopup($(this).attr('data-wall'));
        });

        $popup.on('click', '.upload-popup-close', closePopup);

        // Click on the dark backdrop (outside the white box) closes the popup
        $popup.on('click', function (event) {
            if (event.target === popup) {
                closePopup();
            }
        });

        // Escape is handled by <dialog> itself : this runs for every way of closing
        $popup.on('close', function () {
            $html.removeClass('wv-popup-open');
        });
        /* ----- END : Open / close popup ----- */


        /* ----- START : Interior / Exterior (tabs on mobile, the clicked card on desktop) ----- */
        function setWall(wall) {
            currentWall = wall === 'exterior' ? 'exterior' : 'interior';
            $wallTabs.each(function () {
                $(this).attr('aria-pressed', $(this).attr('data-wall') === currentWall ? 'true' : 'false');
            });
            $groups.each(function () {
                $(this).prop('hidden', $(this).attr('data-wall') !== currentWall);
            });
        }

        $popup.on('click', '.wall-tab', function () {
            setWall($(this).attr('data-wall'));
        });
        /* ----- END : Interior / Exterior ----- */


        /* ----- START : Room pills ----- */
        $popup.on('click', '.room-pill', function () {
            let $group = $(this).closest('.template-group');
            let room = $(this).attr('data-room');

            setPressed($group.find('.room-pill'), this);
            $group.find('.template-panel').each(function () {
                $(this).prop('hidden', $(this).attr('data-room') !== room);
            });

            // Mobile : bring the chosen pill fully into view in the scrolling row
            if (this.scrollIntoView) {
                this.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }
        });
        /* ----- END : Room pills ----- */


        /* ----- START : Templates ----- */
        $popup.on('click', '.template-item', function () {
            let $img = $(this).find('img');
            let img = $img[0];

            setPressed($(this).closest('.template-group').find('.template-item'), this);
            selectImage({
                source: 'template',
                room: $(this).closest('.template-panel').attr('data-room') || '',
                // currentSrc = the desktop or mobile image the browser actually shows
                imageUrl: img ? (img.currentSrc || $img.attr('src')) : ''
            });
        });
        /* ----- END : Templates ----- */


        /* ----- START : Upload messages + loader ----- */
        function showMessage(text, type) {
            $message
                .text(text)
                .removeClass('is-error is-success')
                .addClass('is-' + type)
                .prop('hidden', false);
            $dropzone.toggleClass('has-error', type === 'error');
        }

        function clearMessage() {
            $message.text('').removeClass('is-error is-success').prop('hidden', true);
            $dropzone.removeClass('has-error');
        }

        function setBusy(isBusy) {
            busy = isBusy;
            $input.prop('disabled', isBusy);
            $dropzone.toggleClass('is-uploading', isBusy).attr('aria-busy', isBusy ? 'true' : 'false');
            clearTimeout(loaderTimer);
            if (isBusy) {
                loaderTimer = setTimeout(function () {
                    $loader.prop('hidden', false);
                }, SETTINGS.loaderDelayMs);
            } else {
                $loader.prop('hidden', true);
            }
        }
        /* ----- END : Upload messages + loader ----- */


        /* ----- START : Upload flow ----- */
        function handleFiles(files) {
            if (busy) {
                return;
            }
            clearMessage();

            let error = checkFileList(files) || checkFile(files[0]);
            if (error) {
                showMessage(formatMessage(error), 'error');
                return;
            }

            let file = files[0];
            let url = null;
            setBusy(true);

            checkSignature(file)
                .then(function () {
                    url = URL.createObjectURL(file);
                    return checkImageOpens(url);
                })
                .then(function () {
                    return uploadImage(file);
                })
                .then(function () {
                    setBusy(false);
                    if (uploadedUrl) {
                        URL.revokeObjectURL(uploadedUrl);
                    }
                    uploadedUrl = url;
                    showMessage(formatMessage('success', file.name), 'success');
                    selectImage({ source: 'upload', file: file, imageUrl: url });
                })
                .catch(function (key) {
                    setBusy(false);
                    if (url) {
                        URL.revokeObjectURL(url);
                    }
                    showMessage(formatMessage(typeof key === 'string' ? key : 'uploadError'), 'error');
                });
        }

        $input.on('change', function () {
            handleFiles(this.files);
            $(this).val(''); // lets the same file be chosen again after an error
        });
        /* ----- END : Upload flow ----- */


        /* ----- START : Drag & drop ----- */
        $dropzone.on('dragenter dragover', function (event) {
            event.preventDefault();
            $dropzone.addClass('is-dragover');
        });

        $dropzone.on('dragleave', function (event) {
            if (!$.contains($dropzone[0], event.relatedTarget)) {
                $dropzone.removeClass('is-dragover');
            }
        });

        $dropzone.on('drop', function (event) {
            let dataTransfer = event.originalEvent.dataTransfer;
            event.preventDefault();
            event.stopPropagation();
            $dropzone.removeClass('is-dragover');
            handleFiles(dataTransfer ? dataTransfer.files : null);
        });

        // A file dropped elsewhere in the popup must not open in the browser tab
        $popup.on('dragover drop', function (event) {
            event.preventDefault();
        });
        /* ----- END : Drag & drop ----- */


        /* ----- START : Image selected (hand-over to the next step) ----- */
        // detail : { source: 'upload' | 'template', wall, room?, file?, imageUrl }
        function selectImage(detail) {
            detail.wall = currentWall;
            $page.trigger('webvisualizer:imageselected', [detail]);
            // NEXT STEP : close the popup and open the visualiser screen here, e.g. closePopup();
        }
        /* ----- END : Image selected ----- */
    }
    /* END : Visualiser */


    /* ---------------------------------------------------------------
     * START : Init (on DOM ready)
     * --------------------------------------------------------------- */
    $(function () {
        $('.visualizer-page').each(function (index) {
            initVisualizer($(this), index);
        });
    });
    /* END : Init */
})(jQuery);
