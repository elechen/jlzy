(function () {
  function resolveGameUrl(relPath) {
    return new URL('./game/' + relPath, window.location.href).href;
  }

  window.boot = function () {
    var settings = window._CCSettings;
    window._CCSettings = undefined;

    if (!settings) {
      console.error('[boot] window._CCSettings is missing.');
      return;
    }

    var onProgress = null;
    var RESOURCES = cc.AssetManager.BuiltinBundleName.RESOURCES;
    var INTERNAL = cc.AssetManager.BuiltinBundleName.INTERNAL;
    var MAIN = cc.AssetManager.BuiltinBundleName.MAIN;

    function setLoadingDisplay() {
      var splash = document.getElementById('web-splash');
      var progressBar = document.getElementById('web-splash-bar');
      var progressText = document.getElementById('web-splash-text');
      onProgress = function (finish, total) {
        var percent = total > 0 ? Math.min(100, (100 * finish) / total) : 0;
        if (progressBar) {
          progressBar.style.width = percent.toFixed(1) + '%';
        }
        if (progressText) {
          progressText.textContent = '加载游戏资源 ' + Math.round(percent) + '%';
        }
      };
      if (splash) {
        splash.style.display = 'flex';
      }
      if (progressBar) {
        progressBar.style.width = '5%';
      }

      cc.director.once(cc.Director.EVENT_AFTER_SCENE_LAUNCH, function () {
        if (splash) {
          splash.classList.add('is-hidden');
          window.setTimeout(function () {
            splash.style.display = 'none';
          }, 260);
        }
      });
    }

    var onStart = function () {
      cc.view.enableRetina(true);
      cc.view.resizeWithBrowserSize(true);

      if (cc.sys.isBrowser) {
        setLoadingDisplay();
      }

      if (cc.sys.isMobile) {
        cc.view.setOrientation(cc.macro.ORIENTATION_PORTRAIT);
      }

      var launchScene = settings.launchScene;
      var bundle = cc.assetManager.bundles.find(function (b) {
        return b.getSceneInfo(launchScene);
      });

      if (!bundle) {
        console.error('[boot] Launch scene bundle not found:', launchScene);
        return;
      }

      bundle.loadScene(launchScene, null, onProgress, function (err, scene) {
        if (err) {
          console.error('[boot] Failed to load launch scene:', err);
          return;
        }
        cc.director.runSceneImmediate(scene);
        var canvas = document.getElementById('GameCanvas');
        if (canvas) {
          canvas.style.visibility = 'visible';
        }
      });
    };

    var option = {
      id: 'GameCanvas',
      debugMode: settings.debug ? cc.debug.DebugMode.INFO : cc.debug.DebugMode.ERROR,
      showFPS: false,
      frameRate: 60,
      groupList: settings.groupList,
      collisionMatrix: settings.collisionMatrix,
    };

    cc.assetManager.init({
      bundleVers: settings.bundleVers,
      remoteBundles: settings.remoteBundles,
      server: settings.server,
    });

    var bundleRoot = [INTERNAL];
    if (settings.hasResourcesBundle) {
      bundleRoot.push(RESOURCES);
    }

    var expected = bundleRoot.length + 1;
    var count = 0;

    function onStepComplete(err) {
      if (err) {
        console.error('[boot] Failed to load bundle/script:', err);
        return;
      }
      count++;
      if (count === expected) {
        cc.assetManager.loadBundle(resolveGameUrl('assets/' + MAIN), function (mainErr) {
          if (mainErr) {
            console.error('[boot] Failed to load main bundle:', mainErr);
            return;
          }
          cc.game.run(option, onStart);
        });
      }
    }

    var pluginScripts = (settings.jsList || []).map(function (x) {
      return resolveGameUrl('src/' + x);
    });
    if (pluginScripts.length > 0) {
      cc.assetManager.loadScript(pluginScripts, onStepComplete);
    } else {
      onStepComplete(null);
    }

    for (var i = 0; i < bundleRoot.length; i++) {
      cc.assetManager.loadBundle(resolveGameUrl('assets/' + bundleRoot[i]), onStepComplete);
    }
  };
})();
