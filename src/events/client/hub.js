const chalk = require('chalk');
const axios = require('axios');
const { DateTime } = require('luxon');
const dbConnection = require('../../database.js');
const { version } = require('../../../package.json');
const { emoteFile, checkUnits, forecastDay, conditionText, updateTypeText, hourlyForecast, currentConditionEmote } = require('../../utils.js');
const {
	ButtonStyle,
	MessageFlags,
	ButtonBuilder,
	ComponentType,
	SectionBuilder,
	ActionRowBuilder,
	ContainerBuilder,
	TextDisplayBuilder,
	CollapsibleBuilder,
	OverflowMenuBuilder,
	SeparatorSpacingSize,
	CollapsibleItemBuilder,
	OverflowMenuGroupBuilder,
} = require('discord.js');

const importantDates = require(`../../data/dates.json`);
const emotes = require(`../../data/${emoteFile(Bun.env.DEBUG)}Emotes.json`);

const wait = n => new Promise(resolve => setTimeout(resolve, n));

module.exports = {
	name: 'clientReady',
	once: true,
	async execute(client) {
		if (Bun.env.ENABLED == 'false') return;

		async function updateHubData() {
			const getSettings =
				await dbConnection`SELECT showforecast, showforecast_update, showbotdata, showbotdata_update, location, location_update, units, units_update, alerts, alerts_update, update_type, last_updated FROM hub_settings WHERE guild_id = ${Bun.env.SERVER_ID}`.then(
					res => res[0],
				);

			const location = getSettings.location;

			const locations = require(`../../data/locations.json`);

			let lat = locations[location].latitude;
			let long = locations[location].longitude;

			const weatherURL = axios.get(`https://api.pirateweather.net/forecast/${Bun.env.WEATHER_API_KEY}/${lat},${long}?units=${getSettings.units}&exclude=minutely,flags`);
			const geoURL = axios.get(`https://api.geoapify.com/v1/geocode/reverse?lat=${lat}&lon=${long}&lang=en&limit=1&format=json&apiKey=${Bun.env.GEO_API_KEY}`);

			await axios
				.all([weatherURL, geoURL])
				.then(
					axios.spread(async (...res) => {
						const weatherData = res[0].data;
						const geoData = res[1].data;
						const apiData = res[0].headers;

						const nowUnix = Math.floor(Date.now() / 1000);

						const nowCondition = conditionText(weatherData.currently.summary);
						const todaySunriseTime = weatherData.daily.data[0].sunriseTime;
						const todaySunsetTime = weatherData.daily.data[0].sunsetTime;

						const isDayTime = nowUnix >= todaySunriseTime && nowUnix < todaySunsetTime ? 1 : 0;

						const getUnits = checkUnits(getSettings.units);

						const date = weatherData.daily.data[0].time;
						const formattedDate = DateTime.fromSeconds(date).toFormat('MM-dd');

						// TODO: Reminders
						// TODO: Shift Tracking

						const hubContainer = new ContainerBuilder();

						const versionText = new TextDisplayBuilder().setContent(`-# **v${version}**`);

						hubContainer.addTextDisplayComponents(versionText);

						const importantDateText = formattedDate in importantDates ? `\n-# ${emotes.listArrow} ***Today is ${importantDates[formattedDate].name}! ${importantDates[formattedDate].emote}***\n` : `\n`;

						const headerText = new TextDisplayBuilder().setContent(
							`# ${currentConditionEmote(isDayTime, nowCondition)} Weather for ${geoData.results[0].city}, ${geoData.results[0].state_code}${importantDateText}-# ${
								emotes.listArrow
							} Conditions are ${nowCondition} as of <t:${weatherData.currently.time}:t>\n-# ${emotes.listArrow} Winds at ${Math.floor(weatherData.currently.windSpeed)} ${
								checkUnits(getSettings.units).wind
							}, with gusts up to ${Math.floor(weatherData.currently.windGust)} ${checkUnits(getSettings.units).wind}`,
						);

						const overflowMenu = new OverflowMenuBuilder().addGroups(
							new OverflowMenuGroupBuilder().setLabel('Location').addComponents(
								item => item.setCustomId('set_weather_home').setLabel('Home'),
								item => item.setCustomId('set_weather_work').setLabel('Work'),
								item => item.setCustomId('set_weather_chicago').setLabel('Chicago'),
								item => item.setCustomId('set_weather_toast').setLabel('Toast'),
								item => item.setCustomId('set_weather_bestie').setLabel('Bestie'),
							),

							new OverflowMenuGroupBuilder().addComponents(item => item.setCustomId('toggle_units').setLabel('Toggle Units')),
						);

						const headerSection = new SectionBuilder().addTextDisplayComponents(headerText).setOverflowMenuAccessory(overflowMenu);

						const currentText = new TextDisplayBuilder().setContent(
							`### Current Temperature: ${weatherData.currently.temperature.toFixed(1)}°${checkUnits(getSettings.units).temperature}\n-# 🌡️ Feels Like: ${weatherData.currently.apparentTemperature.toFixed(
								1,
							)}°${checkUnits(getSettings.units).temperature}\n-# ${emotes.tempHigh} High of ${weatherData.daily.data[0].temperatureHigh.toFixed(1)}°${checkUnits(getSettings.units).temperature} at <t:${
								weatherData.daily.data[0].temperatureHighTime
							}:t>\n-# ${emotes.tempLow} Low of ${weatherData.daily.data[0].temperatureLow.toFixed(1)}°${checkUnits(getSettings.units).temperature} at <t:${
								weatherData.daily.data[0].temperatureLowTime
							}:t>\n### Daylight & Precipitation\n-# 🌧️ Chance of Precipitation: ${Math.floor(weatherData.currently.precipProbability * 100)}%\n-# ${
								emotes.sunrise
							} Sunrise: <t:${todaySunriseTime}:t> [<t:${todaySunriseTime}:R>]\n-# ${emotes.sunset} Sunset: <t:${todaySunsetTime}:t> [<t:${todaySunsetTime}:R>]`,
						);

						hubContainer.addSectionComponents(headerSection);

						hubContainer.addSeparatorComponents(separator => separator.setSpacing(SeparatorSpacingSize.Small));

						hubContainer.addTextDisplayComponents(currentText);

						hubContainer.addSeparatorComponents(separator => separator.setSpacing(SeparatorSpacingSize.Small));

						// const todoListCollapsible = new CollapsibleItemBuilder()
						// 	.setLabel('ToDo List')
						// 	.setDescription('Stuff ToDo')
						// 	.addSectionComponents(
						// 		new SectionBuilder()
						// 			.addTextDisplayComponents(new TextDisplayBuilder().setContent('# Task List'))
						// 			.setButtonAccessory(new ButtonBuilder().setCustomId('create_task_button').setEmoji(emotes.plus).setStyle(ButtonStyle.Success)),
						// 	);

						// const todoCollapsible = new CollapsibleBuilder().addItems(todoListCollapsible);

						// hubContainer.addCollapsibleComponents(todoCollapsible);

						const hourlyForecastCollapsible = new CollapsibleBuilder({
							items: [
								{
									label: 'Hourly Forecast',
									description: 'Detailed Hourly Outlook',
									components: [
										{
											type: ComponentType.TextDisplay,
											content: `${hourlyForecast(weatherData.hourly.data, weatherData, getUnits.temperature)}`,
										},
									],
								},
							],
						});

						hubContainer.addCollapsibleComponents(hourlyForecastCollapsible);

						const forecastDataCollapsible = new CollapsibleBuilder({
							items: [
								{
									label: '5-Day Forecast',
									description: 'Extended Hyperlocal Outlook',
									components: [
										{
											type: ComponentType.TextDisplay,
											content: `${forecastDay(1, weatherData, getUnits.temperature)}\n${forecastDay(2, weatherData, getUnits.temperature)}\n${forecastDay(3, weatherData, getUnits.temperature)}\n${forecastDay(4, weatherData, getUnits.temperature)}\n${forecastDay(5, weatherData, getUnits.temperature)}`,
										},
									],
								},
							],
						});

						hubContainer.addCollapsibleComponents(forecastDataCollapsible);

						var forecastButtonEmote = emotes.buttonOn;

						const usage = parseInt(apiData['ratelimit-limit']) - parseInt(apiData['ratelimit-remaining']);
						const usagePercent = ((usage / apiData['ratelimit-limit']) * 100).toFixed(2);
						const unixTime = Math.floor(Date.now() / 1000);
						const resetTime = Math.floor(parseInt(apiData['ratelimit-reset']) + unixTime);

						const botDataCollapsible = new CollapsibleBuilder({
							items: [
								{
									label: 'Service Data',
									description: 'Bot Data & Weather API Usage',
									components: [
										{
											type: ComponentType.TextDisplay,
											content: `${emotes.listArrow} Current Usage: ${usage.toLocaleString()}/${parseInt(apiData['ratelimit-limit']).toLocaleString()} (${usagePercent}%)\n${emotes.listArrow} Usage Resets <t:${resetTime}:R>\n${emotes.listArrow} Bot Uptime: <t:${Math.floor(process.uptime() + unixTime)}:R>`,
										},
									],
								},
							],
						});

						hubContainer.addCollapsibleComponents(botDataCollapsible);

						var apiDataButtonEmote = emotes.buttonOn;

						const alertContainer = new ContainerBuilder();

						if (weatherData.alerts.length > 0 && getSettings && getSettings.alerts) {
							const alertText = new TextDisplayBuilder().setContent(
								[
									`# ${emotes.genericAlert} Weather Alerts`,
									`## ${weatherData.alerts[0].title}`,
									`-# ${emotes.listArrow} [View Weather Alert](${weatherData.alerts[0].uri})`,
									`-# ${emotes.listArrow} Issued <t:${weatherData.alerts[0].time}:f> [<t:${weatherData.alerts[0].time}:R>]\n-# ${emotes.listArrow} Expires <t:${weatherData.alerts[0].expires}:f> [<t:${weatherData.alerts[0].expires}:R>]`,
									`\n${emotes.listArrow} **Counties:** ${weatherData.alerts[0].regions.toString().replace(/,/g, ', ').replace('Lake', '**Lake**')}`,
									`\n${weatherData.alerts[0].description
										.replace('* WHAT...', `${emotes.listArrow} **WHAT:** `)
										.replace('* WHERE...', `${emotes.listArrow} **WHERE:** `)
										.replace('* WHEN...', `${emotes.listArrow} **WHEN:** `)
										.replace('* IMPACTS...', `${emotes.listArrow} **IMPACTS:** `)
										.replace('* ADDITIONAL DETAILS...', `${emotes.listArrow} **ADDITIONAL DETAILS:** `)}`,
								].join('\n'),
							);

							alertContainer.addTextDisplayComponents(alertText);

							var apiAlertsButtonEmote = emotes.buttonOn;
						} else {
							var apiAlertsButtonEmote = emotes.buttonOff;
						}

						const lastUpdatedPlusTenSeconds = parseInt(getSettings.lastUpdated) + 10;

						if (Math.floor(DateTime.now().toSeconds()) < lastUpdatedPlusTenSeconds) {
							hubContainer.addSeparatorComponents(separator => separator.setSpacing(SeparatorSpacingSize.Small));

							const updatedText = new TextDisplayBuilder().setContent(`-# Updated **${updateTypeText(getSettings.updateType)}** at <t:${getSettings.lastUpdated}:T> [<t:${getSettings.lastUpdated}:R>]`);

							hubContainer.addTextDisplayComponents(updatedText);
						}

						const toggleForecastButton = new ButtonBuilder().setCustomId('toggleThreeDayForecast').setEmoji(forecastButtonEmote).setLabel('Forecast').setStyle(ButtonStyle.Secondary);
						const toggleAPIDataButton = new ButtonBuilder().setCustomId('toggleAPIData').setEmoji(apiDataButtonEmote).setLabel('Bot Data').setStyle(ButtonStyle.Secondary);
						const toggleAlertsButton = new ButtonBuilder().setCustomId('toggleAlerts').setEmoji(apiAlertsButtonEmote).setLabel('Alerts').setStyle(ButtonStyle.Secondary);
						const settingsButton = new ButtonBuilder().setCustomId('settings').setEmoji('⚙️').setStyle(ButtonStyle.Secondary);
						// const startShiftButton = new ButtonBuilder().setCustomId('startShift').setLabel('+').setStyle(ButtonStyle.Success).setDisabled(true);
						// const endShiftButton = new ButtonBuilder().setCustomId('endShift').setLabel('-').setStyle(ButtonStyle.Danger).setDisabled(true);

						const buttonRow = new ActionRowBuilder().addComponents(toggleAlertsButton);

						const guild = client.guilds.cache.get(Bun.env.SERVER_ID);
						const channel = guild.channels.cache.get(Bun.env.CHANNEL_ID);

						if (weatherData.alerts.length > 0 && getSettings && getSettings.alerts) {
							var componentList = [hubContainer, alertContainer, buttonRow];
						} else {
							var componentList = [hubContainer, buttonRow];
						}

						channel.messages.fetch(Bun.env.MESSAGE_ID).then(msg => {
							msg.edit({
								embeds: [],
								components: componentList,
								flags: MessageFlags.IsComponentsV2,
							});
						});

						console.log(chalk.blue(`${chalk.bold(`[BOT]`)} Hub Data Updated`));
					}),
				)
				.catch(async error => {
					if (error.response) {
						console.log(chalk.yellow(`${chalk.bold('[Data Lookup Error]')} ${error.response.data}`));

						await wait(5000);

						updateHubData();
					} else if (error.request) {
						console.log(error.request);

						await wait(5000);

						updateHubData();
					} else {
						console.log(error.message);

						await wait(5000);

						updateHubData();
					}
				});
		}

		setInterval(async () => {
			const newDate = new Date();
			const currentSecond = newDate.getSeconds();
			const currentMinute = newDate.getMinutes();

			const getSettings =
				await dbConnection`SELECT showforecast, showforecast_update, showbotdata, showbotdata_update, location, location_update, units, units_update, alerts, alerts_update, update_type, last_updated FROM hub_settings WHERE guild_id = ${Bun.env.SERVER_ID}`.then(
					res => res[0],
				);

			if (currentSecond === 0 && currentMinute % Bun.env.INTERVAL == 0) {
				updateHubData();
			}

			if (getSettings) {
				if (getSettings.showforecast !== getSettings.showforecast_update) {
					await dbConnection`UPDATE hub_settings SET showforecast_update = ${getSettings.showforecast}, update_type = 'forecast', last_updated = ${Math.floor(DateTime.now().toSeconds())} WHERE guild_id = ${Bun.env.SERVER_ID}`.then(
						() => {
							console.log('bread');
						},
					);

					updateHubData();

					console.log(chalk.blue(`${chalk.bold('[BUTTON]')} 3-Day Forecast Toggled`));
				}

				if (getSettings.showbotdata !== getSettings.showbotdata_update) {
					await dbConnection`UPDATE hub_settings SET showbotdata_update = ${getSettings.showbotdata}, update_type = 'api', last_updated = ${Math.floor(DateTime.now().toSeconds())} WHERE guild_id = ${Bun.env.SERVER_ID}`;

					updateHubData();

					console.log(chalk.blue(`${chalk.bold('[BUTTON]')} Bot Data Toggled`));
				}

				if (getSettings.alerts !== getSettings.alerts_update) {
					await dbConnection`UPDATE hub_settings SET alerts_update = ${getSettings.alerts}, update_type = 'alerts', last_updated = ${Math.floor(DateTime.now().toSeconds())} WHERE guild_id = ${Bun.env.SERVER_ID}`;

					updateHubData();

					console.log(chalk.blue(`${chalk.bold('[BUTTON]')} Weather Alerts Toggled`));
				}

				if (getSettings.location !== getSettings.location_update) {
					await dbConnection`UPDATE hub_settings SET location_update = ${getSettings.location}, update_type = 'location', last_updated = ${Math.floor(DateTime.now().toSeconds())} WHERE guild_id = ${Bun.env.SERVER_ID}`;

					updateHubData();

					console.log(chalk.blue(`${chalk.bold('[WEATHER]')} Location Updated`));
				}

				if (getSettings.units !== getSettings.units_update) {
					await dbConnection`UPDATE hub_settings SET units_update = ${getSettings.units}, update_type = 'units', last_updated = ${Math.floor(DateTime.now().toSeconds())} WHERE guild_id = ${Bun.env.SERVER_ID}`;

					updateHubData();

					console.log(chalk.blue(`${chalk.bold('[MODAL]')} Units Updated`));
				}
			}
		}, 1000);

		updateHubData();
	},
};
