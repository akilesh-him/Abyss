require.config({
    urlArgs: 'bust=' + IdConfig.resmodified,
    paths: {
        jquery: '/resources/jquery-3.5.1.min',
        underscore: '/resources/backbone/underscore-min',        
        backbone: '/resources/backbone/backbone-min',
        backbonemarionette: '/resources/backbone.marionette/backbone.marionette.min',
        backbonemarionettemod: '/resources/backbone.marionette/backbone.marionette.mod',
        backbonebabysitter: '/resources/backbone.marionette/backbone.babysitter',
        backbonewreqr: '/resources/backbone.marionette/backbone.wreqr',
        i18next: '/resources/i18next/i18next-1.7.1',
        util: '/js/utils',
        bootstrap: '/resources/bootstrap-3.4.1/js/bootstrap.min',    
        logingeneric: '/js/views/login/logingeneric',
    },
    shim: {
        'util': {
            deps: [
                'backbone',
                'i18next'
            ]
        },             
        'i18next': {
            deps: [
                'jquery'
            ]
        },
        'logingeneric':{
            deps:[
                'backbonemarionettemod',
            ]
        },
        'backbone': {
            deps: [
                'underscore',
                'jquery'
            ],
            exports: 'Backbone'
        },
        'backbonemarionette': {
            deps: [
                'backbone'
            ]
        },
        'backbonemarionettemod': {
            deps: [
                'backbonemarionette'
            ]
        },
        'logingeneric':{
            deps:[
                'backbone',
                'backbonemarionettemod', // our mod, it includes marionette as dep                
                'i18next',              
                'util',
                'bootstrap'
            ],
            exports: 'App'
        }
    },
    waitSeconds: 30
});

require(['logingeneric'], function(App) {
    var login_generic_view = new Login_LoginGenericView({
        el: jQuery("#generic_login")
    });
    login_generic_view.render();
});