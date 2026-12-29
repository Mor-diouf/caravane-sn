package sn.kingbus.app;

import android.animation.ObjectAnimator;
import android.animation.ValueAnimator;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.view.animation.DecelerateInterpolator;
import android.webkit.WebView;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

/**
 * Écran d'ouverture en deux temps :
 * 1. l'écran système d'Android (bleu nuit + logo), imposé par le téléphone ;
 * 2. un grand écran aux couleurs de l'appli (layout/splash_intro) posé au-dessus du site,
 *    retiré en fondu quand la page est affichée, après un temps minimum pour que
 *    le logo se voie bien. Un délai maximum évite de rester bloqué sans réseau.
 */
public class MainActivity extends BridgeActivity {

    private static final long MIN_VISIBLE_MS = 2200;
    private static final long MAX_VISIBLE_MS = 9000;
    private static final long FADE_OUT_MS = 450;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private View intro;
    private ValueAnimator barAnimator;
    private long shownAt;
    private boolean pageReady = false;
    private boolean hiding = false;
    private Boolean previousLightStatusBars = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        // L'écran système disparaît en fondu, laissant voir le grand écran en dessous.
        splash.setOnExitAnimationListener(provider -> {
            View v = provider.getView();
            v.animate().alpha(0f).setDuration(250).withEndAction(provider::remove).start();
        });

        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageCommitVisible(WebView view, String url) {
                onPageReady();
            }

            @Override
            public void onPageLoaded(WebView webView) {
                onPageReady();
            }

            @Override
            public void onReceivedError(WebView webView) {
                onPageReady();
            }
        });

        registerPlugin(FileSaverPlugin.class);
        super.onCreate(savedInstanceState);
        showIntro();
    }

    private void showIntro() {
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        intro = LayoutInflater.from(this).inflate(R.layout.splash_intro, decor, false);
        decor.addView(intro, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        shownAt = SystemClock.uptimeMillis();

        // Icônes de la barre d'état en blanc sur le bleu nuit, le temps de l'écran.
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), decor);
        previousLightStatusBars = bars.isAppearanceLightStatusBars();
        bars.setAppearanceLightStatusBars(false);
        bars.setAppearanceLightNavigationBars(false);

        animateEntrance();
        handler.postDelayed(this::hideIntro, MAX_VISIBLE_MS);
    }

    /** Le logo grandit depuis la taille de l'écran système, puis le nom et le slogan apparaissent. */
    private void animateEntrance() {
        View logo = intro.findViewById(R.id.splash_logo);
        View name = intro.findViewById(R.id.splash_name);
        View slogan = intro.findViewById(R.id.splash_slogan);
        View bottom = intro.findViewById(R.id.splash_bottom);
        View bar = intro.findViewById(R.id.splash_bar);

        for (View v : new View[] { name, slogan, bottom }) {
            v.setAlpha(0f);
            v.setTranslationY(dp(14));
        }

        // Avant le premier dessin : placer le logo au centre de l'écran, à la taille du logo
        // de l'écran système (disque de 184 dp contre 240 dp ici), pour un passage sans saut.
        intro.getViewTreeObserver().addOnPreDrawListener(new android.view.ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                intro.getViewTreeObserver().removeOnPreDrawListener(this);
                int[] at = new int[2];
                logo.getLocationInWindow(at);
                int[] root = new int[2];
                intro.getLocationInWindow(root);
                float logoCenter = at[1] - root[1] + logo.getHeight() / 2f;
                logo.setTranslationY(intro.getHeight() / 2f - logoCenter);
                logo.setScaleX(184f / 240f);
                logo.setScaleY(184f / 240f);
                logo.animate().scaleX(1f).scaleY(1f).translationY(0).setStartDelay(150).setDuration(750)
                    .setInterpolator(new DecelerateInterpolator(2f)).start();
                name.animate().alpha(1f).translationY(0).setStartDelay(550).setDuration(500).start();
                slogan.animate().alpha(1f).translationY(0).setStartDelay(700).setDuration(500).start();
                bottom.animate().alpha(1f).translationY(0).setStartDelay(900).setDuration(500).start();
                return true;
            }
        });

        // Barre de chargement : un trait ambre qui va et vient.
        bar.post(() -> {
            View track = (View) bar.getParent();
            float travel = track.getWidth() - bar.getWidth();
            barAnimator = ObjectAnimator.ofFloat(bar, "translationX", 0f, travel);
            barAnimator.setDuration(900);
            barAnimator.setRepeatMode(ValueAnimator.REVERSE);
            barAnimator.setRepeatCount(ValueAnimator.INFINITE);
            barAnimator.setInterpolator(new AccelerateDecelerateInterpolator());
            barAnimator.start();
        });
    }

    private void onPageReady() {
        handler.post(() -> {
            if (pageReady) return;
            pageReady = true;
            long elapsed = SystemClock.uptimeMillis() - shownAt;
            handler.postDelayed(this::hideIntro, Math.max(0, MIN_VISIBLE_MS - elapsed));
        });
    }

    private void hideIntro() {
        if (intro == null || hiding) return;
        hiding = true;
        handler.removeCallbacksAndMessages(null);
        intro.animate().alpha(0f).setDuration(FADE_OUT_MS).withEndAction(() -> {
            if (barAnimator != null) barAnimator.cancel();
            ViewGroup parent = (ViewGroup) intro.getParent();
            if (parent != null) parent.removeView(intro);
            intro = null;
            if (previousLightStatusBars != null) {
                WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
                bars.setAppearanceLightStatusBars(previousLightStatusBars);
                bars.setAppearanceLightNavigationBars(previousLightStatusBars);
            }
        }).start();
    }

    private float dp(float v) {
        return v * getResources().getDisplayMetrics().density;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (barAnimator != null) barAnimator.cancel();
        super.onDestroy();
    }
}
