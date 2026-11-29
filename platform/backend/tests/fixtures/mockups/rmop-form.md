# Metadata Details: CORE_DEV

# Form Structure: DataProcessor.РабочееМестоОператораПрокатаГорнолыжногоСнаряжения.Form.ФормаВыдачиВПрокат

## Items

- ФормаКоманднаяПанель (type: AutoCommandBar, id: -1, visible: false)
- ГруппаПанелей (type: FormGroup, id: 760, title: Группа панелей, group: UsualGroupExtInfo AlwaysHorizontal Auto)
  - ОперационнаяПанель (type: FormGroup, id: 762, title: Операционная панель, group: UsualGroupExtInfo Vertical Auto)
    - ГруппаРабочая (type: FormGroup, id: 683, title: Группа рабочая, group: UsualGroupExtInfo AlwaysHorizontal Auto)
      - Кнопки (type: FormGroup, id: 931, title: Кнопки, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - ВыдачаВПрокат (type: Button, id: 687, command: Команда_ВыдачаВПрокат)
        - ВозвратИзПроката (type: Button, id: 685, command: Команда_ВозвратИзПроката)
        - КомандаДашборд (type: Button, id: 1069, command: КомандаДашборд)
        - Команда_Переклейка (type: Button, id: 869, command: Команда_Переклейка)
      - Команды (type: FormGroup, id: 920, title: Команды, group: UsualGroupExtInfo Vertical Auto)
        - ТоварыПоискБаркоду (type: Button, id: 56, command: ПоискПоБаркоду)
        - Настройки (type: Button, id: 922, command: Настройки)
      - Информация (type: FormGroup, id: 689, title: Информация, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - ГрДанных1 (type: FormGroup, id: 924, title: Гр данных1, group: UsualGroupExtInfo Vertical Auto)
          - СкладВыдачи (type: FormField, id: 691, dataPath: СкладВыдачи, field: type=InputField editMode=Enter)
          - РабочееМесто (type: FormField, id: 786, dataPath: РабочееМесто, field: type=InputField editMode=Enter)
        - ГрДанных2 (type: FormGroup, id: 926, title: Гр данных2, group: UsualGroupExtInfo Vertical Auto)
          - РабочийСтолОператора (type: FormField, id: 917, dataPath: РабочийСтолОператора, field: type=InputField editMode=Enter)
          - ОператорРабочегоСтола (type: FormField, id: 928, dataPath: ТекущийОператор, field: type=InputField editMode=Enter)
      - грОпераций (type: FormGroup, id: 877, title: Гр операций, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - СобратьЗаказ (type: Button, id: 784, visible: false, command: СобратьЗаказ)
        - ВыбратьЗаказ (type: Button, id: 879, command: ВыбратьЗаказ)
    - ГрСтолов (type: FormGroup, id: 1, title: Гр столов, group: UsualGroupExtInfo AlwaysHorizontal Auto)
      - Стол1 (type: FormGroup, id: 315, title: Стол1, group: UsualGroupExtInfo Vertical Auto)
        - МоментВыдачи_Стол1 (type: FormField, id: 1083, visible: false, dataPath: МоментВыдачи_Стол1, field: type=InputField editMode=Enter)
        - ЗаказСнаряжения_Стол1 (type: FormField, id: 792, dataPath: ЗаказСнаряжения_Стол1, field: type=InputField editMode=Enter)
        - грКнопки1 (type: FormGroup, id: 1092, title: Гр кнопки1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ИзменитьУслугу1 (type: Button, id: 871, title: Змінити послугу, command: ИзменитьУслугу1)
        - ГрКонтрагент_Стол1 (type: FormGroup, id: 881, title: Гр контрагент стол1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - Контрагент_Стол1 (type: FormField, id: 323, dataPath: Контрагент_Стол1, field: type=InputField editMode=Enter)
          - Телефон_Стол1 (type: Decoration, id: 886, title: Телефон стол 1)
        - Склад_Стол1 (type: FormField, id: 892, dataPath: Склад_Стол1, field: type=InputField editMode=Enter)
        - Биометрия1 (type: FormGroup, id: 697, title: Биометрия1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - Био_Вес_Стол1 (type: FormField, id: 699, dataPath: Био_Вес_Стол1, field: type=InputField editMode=Enter)
          - Био_Рост_Стол1 (type: FormField, id: 702, dataPath: Био_Рост_Стол1, field: type=InputField editMode=Enter)
          - Био_Обувь_Стол1 (type: FormField, id: 705, dataPath: Био_Обувь_Стол1, field: type=InputField editMode=Enter)
        - Активация1 (type: FormGroup, id: 1073, title: Активация1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - АктивироватьСтол4 (type: Button, id: 1071, command: АктивироватьСтол1)
          - УказатьЯчейку1 (type: Button, id: 326, title:  , command: УказатьЯчейку1)
        - Горизонт11 (type: FormGroup, id: 933, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд11 (type: FormGroup, id: 935, title: Горизон команд11, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт21 (type: FormGroup, id: 937, title: Горизонт21, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд21 (type: FormGroup, id: 939, title: Горизон команд, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт31 (type: FormGroup, id: 941, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд31 (type: FormGroup, id: 943, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт41 (type: FormGroup, id: 945, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд41 (type: FormGroup, id: 947, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт51 (type: FormGroup, id: 1029, title: Горизонт51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд51 (type: FormGroup, id: 1031, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт61 (type: FormGroup, id: 1033, title: Горизонт61, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд61 (type: FormGroup, id: 1035, title: Горизон команд61, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт71 (type: FormGroup, id: 1037, title: Горизонт71, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд71 (type: FormGroup, id: 1039, title: Горизон команд71, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт81 (type: FormGroup, id: 1041, title: Горизонт81, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд81 (type: FormGroup, id: 1043, title: Горизон команд81, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Команды_Стол1 (type: FormGroup, id: 708, title: Команды стол1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ПечатьНакладной1 (type: Button, id: 671, command: ПечатьНакладной1)
          - Оплатить1 (type: Button, id: 1094, title: Сплатити, command: Оплатить1)
          - ЗакрытьНакладную1 (type: Button, id: 673, command: ЗакрытьНакладную1)
      - Стол2 (type: FormGroup, id: 416, title: Стол 2, group: UsualGroupExtInfo Vertical Auto)
        - МоментВыдачи_Стол2 (type: FormField, id: 1086, visible: false, dataPath: МоментВыдачи_Стол2, field: type=InputField editMode=Enter)
        - ЗаказСнаряжения_Стол2 (type: FormField, id: 795, dataPath: ЗаказСнаряжения_Стол2, field: type=InputField editMode=Enter)
        - ИзменитьУслугу2 (type: Button, id: 873, command: ИзменитьУслугу2)
        - ГрКонтрагент_Стол2 (type: FormGroup, id: 895, title: Гр контрагент стол1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - Контрагент_Стол2 (type: FormField, id: 424, dataPath: Контрагент_Стол2, field: type=InputField editMode=Enter)
          - Телефон_Стол2 (type: Decoration, id: 900, title: Телефон стол 2)
        - Склад_Стол2 (type: FormField, id: 903, dataPath: Склад_Стол2, field: type=InputField editMode=Enter)
        - Биометрия2 (type: FormGroup, id: 710, title: Биометрия1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - Био_Вес_Стол2 (type: FormField, id: 712, dataPath: Био_Вес_Стол2, field: type=InputField editMode=Enter)
          - Био_Рост_Стол2 (type: FormField, id: 715, dataPath: Био_Рост_Стол2, field: type=InputField editMode=Enter)
          - Био_Обувь_Стол2 (type: FormField, id: 718, dataPath: Био_Обувь_Стол2, field: type=InputField editMode=Enter)
        - Активировать2 (type: FormGroup, id: 1077, title: Активировать2, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - АктивироватьСтол2 (type: Button, id: 427, command: АктивироватьСтол2)
          - УказатьЯчейку2 (type: Button, id: 1075, command: УказатьЯчейку2)
        - Горизонт12 (type: FormGroup, id: 965, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд12 (type: FormGroup, id: 967, title: Горизон команд11, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт22 (type: FormGroup, id: 969, title: Горизонт21, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд22 (type: FormGroup, id: 971, title: Горизон команд, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт32 (type: FormGroup, id: 973, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд32 (type: FormGroup, id: 975, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт42 (type: FormGroup, id: 977, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд42 (type: FormGroup, id: 979, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт52 (type: FormGroup, id: 981, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд52 (type: FormGroup, id: 983, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт62 (type: FormGroup, id: 1045, title: Горизонт62, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд62 (type: FormGroup, id: 1047, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт72 (type: FormGroup, id: 1049, title: Горизонт62, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд72 (type: FormGroup, id: 1051, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт82 (type: FormGroup, id: 1053, title: Горизонт82, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд82 (type: FormGroup, id: 1055, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Команды_Стол2 (type: FormGroup, id: 721, title: Команды стол1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ПечатьНакладной2 (type: Button, id: 675, command: ПечатьНакладной2)
          - Оплатить2 (type: Button, id: 1096, command: Оплатить2)
          - ЗакрытьНакладную2 (type: Button, id: 677, command: ЗакрытьНакладную2)
      - Стол3 (type: FormGroup, id: 501, title: Стол 3, group: UsualGroupExtInfo Vertical Auto)
        - МоментВыдачи_Стол3 (type: FormField, id: 1089, visible: false, dataPath: МоментВыдачи_Стол3, field: type=InputField editMode=Enter)
        - ЗаказСнаряжения_Стол3 (type: FormField, id: 798, dataPath: ЗаказСнаряжения_Стол3, field: type=InputField editMode=Enter)
        - ИзменитьУслугу3 (type: Button, id: 875, command: ИзменитьУслугу3)
        - ГрКонтрагент_Стол3 (type: FormGroup, id: 909, title: Гр контрагент стол1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - Контрагент_Стол3 (type: FormField, id: 509, dataPath: Контрагент_Стол3, field: type=InputField editMode=Enter)
          - Телефон_Стол3 (type: Decoration, id: 914, title: Телефон стол 3)
        - Склад_Стол3 (type: FormField, id: 906, dataPath: Склад_Стол3, field: type=InputField editMode=Enter)
        - Биометрия3 (type: FormGroup, id: 723, title: Биометрия1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - Био_Вес_Стол3 (type: FormField, id: 725, dataPath: Био_Вес_Стол3, field: type=InputField editMode=Enter)
          - Био_Рост_Стол3 (type: FormField, id: 728, dataPath: Био_Рост_Стол3, field: type=InputField editMode=Enter)
          - Био_Обувь_Стол3 (type: FormField, id: 731, dataPath: Био_Обувь_Стол3, field: type=InputField editMode=Enter)
        - Активировать3 (type: FormGroup, id: 1081, title: Активировать3, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - АктивироватьСтол3 (type: Button, id: 512, command: АктивироватьСтол3)
          - УказатьЯчейку3 (type: Button, id: 1079, command: УказатьЯчейку3)
        - Горизонт13 (type: FormGroup, id: 997, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд13 (type: FormGroup, id: 999, title: Горизон команд11, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт23 (type: FormGroup, id: 1001, title: Горизонт21, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд23 (type: FormGroup, id: 1003, title: Горизон команд, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт33 (type: FormGroup, id: 1005, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд33 (type: FormGroup, id: 1007, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт43 (type: FormGroup, id: 1009, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд43 (type: FormGroup, id: 1011, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт53 (type: FormGroup, id: 1013, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд53 (type: FormGroup, id: 1015, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт63 (type: FormGroup, id: 1057, title: Горизонт63, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд63 (type: FormGroup, id: 1059, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт73 (type: FormGroup, id: 1061, title: Горизонт73, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд73 (type: FormGroup, id: 1063, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Горизонт83 (type: FormGroup, id: 1065, title: Горизонт83, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ГоризонКоманд83 (type: FormGroup, id: 1067, title: Горизон команд51, group: UsualGroupExtInfo AlwaysHorizontal Auto)
        - Команды_Стол3 (type: FormGroup, id: 734, title: Команды стол1, group: UsualGroupExtInfo AlwaysHorizontal Auto)
          - ПечатьНакладной3 (type: Button, id: 679, command: ПечатьНакладной3)
          - Оплатить3 (type: Button, id: 1098, command: Оплатить3)
          - ЗакрытьНакладную3 (type: Button, id: 681, command: ЗакрытьНакладную3)

## Attributes

| Name | Synonym | Type | Main | SavedData |
| --- | --- | --- | --- | --- |
| Объект |  | DataProcessorObject.РабочееМестоОператораПрокатаГорнолыжногоСнаряжения | true | false |
| ВыдачаВПрокат_Стол1 |  | DocumentRef.ВыдачаВПрокат | false | false |
| АктивныйСтол | Активный стол | Number | false | false |
| Контрагент_Стол1 |  | CatalogRef.Контрагенты | false | false |
| ЗаказаннаяУслуга_Стол1 |  | CatalogRef.Номенклатура | false | false |
| КомплектацияУслуги_Стол1 |  | CatalogRef.ВариантыКомплектацииУслуги | false | false |
| Контрагент_Стол2 |   | CatalogRef.Контрагенты | false | false |
| Контрагент_Стол3 |  | CatalogRef.Контрагенты | false | false |
| КомплектацияУслуги_Стол2 |  | CatalogRef.ВариантыКомплектацииУслуги | false | false |
| КомплектацияУслуги_Стол3 |  | CatalogRef.ВариантыКомплектацииУслуги | false | false |
| ЗаказаннаяУслуга_Стол2 |  | CatalogRef.Номенклатура | false | false |
| ЗаказаннаяУслуга_Стол3 |  | CatalogRef.Номенклатура | false | false |
| ВыдачаВПрокат_Стол2 |  | DocumentRef.ВыдачаВПрокат | false | false |
| ВыдачаВПрокат_Стол3 |  | DocumentRef.ВыдачаВПрокат | false | false |
| СкладВыдачи | Склад выдачи | CatalogRef.Склады | false | false |
| Оператор | Оператор | CatalogRef.Пользователи | false | false |
| Био_Вес_Стол1 | Био вес стол1 | Number | false | false |
| Био_Рост_Стол1 | Био вес стол1 | Number | false | false |
| Био_Обувь_Стол1 | Био обувь стол1 | Number | false | false |
| Био_Вес_Стол2 | Био вес стол1 | Number | false | false |
| Био_Вес_Стол3 | Био вес стол1 | Number | false | false |
| Био_Обувь_Стол2 | Био обувь стол1 | Number | false | false |
| Био_Обувь_Стол3 | Био обувь стол1 | Number | false | false |
| Био_Рост_Стол2 | Био вес стол1 | Number | false | false |
| Био_Рост_Стол3 | Био вес стол1 | Number | false | false |
| РабочееМесто | Рабочее место | CatalogRef.РабочиеМеста | false | false |
| ЗаказСнаряжения_Стол1 |  | DocumentRef.ЗаказСнаряжения, DocumentRef.ЗаказКлиента | false | false |
| ЗаказСнаряжения_Стол2 |  | DocumentRef.ЗаказСнаряжения, DocumentRef.ЗаказКлиента | false | false |
| ЗаказСнаряжения_Стол3 |  | DocumentRef.ЗаказСнаряжения, DocumentRef.ЗаказКлиента | false | false |
| ИспользоватьПодключаемоеОборудование | Використовувати обладнання для підключення | Boolean | false | false |
| ПоддерживаемыеТипыПодключаемогоОборудования | Підтримувані типи обладнання для підключення | String | false | false |
| Склад_Стол1 | Склад стол1 | CatalogRef.Склады | false | false |
| Склад_Стол2 | Склад стол1 | CatalogRef.Склады | false | false |
| Склад_Стол3 | Склад стол1 | CatalogRef.Склады | false | false |
| СкладЗаказа_Стол1 | Склад стол 1 | CatalogRef.Склады | false | false |
| СкладЗаказа_Стол2 | Склад стол 2 | CatalogRef.Склады | false | false |
| СкладЗаказа_Стол3 | Склад стол 3 | CatalogRef.Склады | false | false |
| УпрощенноеРабочееМестоОператора | Упрощенное рабочее место оператора | Boolean | false | false |
| РабочийСтолОператора | Рабочий стол оператора | CatalogRef.СтруктураПредприятия | false | false |
| ТекущийОператор | Текущий оператор | CatalogRef.Сотрудники | false | false |
| ВходЗапрещен | Вход запрещен | Boolean | false | false |
| МоментВыдачи_Стол1 | Момент выдачи стол1 | Date | false | false |
| МоментВыдачи_Стол2 | Момент выдачи стол1 | Date | false | false |
| МоментВыдачи_Стол3 | Момент выдачи стол1 | Date | false | false |
| ЗалогДоВыдачи | Залог до выдачи | Boolean | false | false |
| ВидВыдачи_Стол1 |  | EnumRef.ВидыВыдачиВПрокат | false | false |
| ВидВыдачи_Стол2 |  | EnumRef.ВидыВыдачиВПрокат | false | false |
| ВидВыдачи_Стол3 |  | EnumRef.ВидыВыдачиВПрокат | false | false |

## Commands

| Name | Title | Action handler |
| --- | --- | --- |
| ПоискПоБаркоду | Поиск по баркоду | ПоискПоБаркоду |
| АктивироватьСтол1 | Активувати стіл 1 | АктивироватьСтол |
| АктивироватьСтол2 | Активувати стіл 2 | АктивироватьСтол |
| АктивироватьСтол3 | Активувати стіл 3 | АктивироватьСтол |
| АктивироватьСтол4 | Активувати стіл 4 | АктивироватьСтол |
| ПечатьНакладной1 | Надрукувати | ПечатьНакладной |
| ЗакрытьНакладную1 | Зачинити | ЗакрытьНакладную |
| ЗакрытьНакладную2 | Зачинити | ЗакрытьНакладную |
| ЗакрытьНакладную3 | Зачинити | ЗакрытьНакладную |
| ЗакрытьНакладную4 | Зачинити | ЗакрытьНакладную |
| ПечатьНакладной2 | Надрукувати | ПечатьНакладной |
| ПечатьНакладной3 | Надрукувати | ПечатьНакладной |
| ПечатьНакладной4 | Напечатать | ПечатьНакладной |
| Команда_ВозвратИзПроката | Повернення з прокату | Команда_ВозвратИзПроката |
| Команда_ВыдачаВПрокат | Видача у прокат | Команда_ВыдачаВПрокат |
| УбратьСнаряжени11 | _ | УбратьСнаряжени |
| СобратьЗаказ | Собрать заказ | СобратьЗаказ |
| УбратьСнаряжени21 | _ | УбратьСнаряжени |
| УбратьСнаряжени31 | _ | УбратьСнаряжени |
| УбратьСнаряжени41 | _ | УбратьСнаряжени |
| УбратьСнаряжени12 | _ | УбратьСнаряжени |
| УбратьСнаряжени22 | _ | УбратьСнаряжени |
| УбратьСнаряжени32 | _ | УбратьСнаряжени |
| УбратьСнаряжени42 | _ | УбратьСнаряжени |
| УбратьСнаряжени13 | _ | УбратьСнаряжени |
| УбратьСнаряжени23 | _ | УбратьСнаряжени |
| УбратьСнаряжени33 | _ | УбратьСнаряжени |
| УбратьСнаряжени43 | _ | УбратьСнаряжени |
| Команда_Переклейка | Переклейка | Команда_Переклейка |
| ИзменитьУслугу1 | Изменить услугу1 | ИзменитьУслугу |
| ИзменитьУслугу2 | Изменить услугу2 | ИзменитьУслугу |
| ИзменитьУслугу3 | Изменить услугу3 | ИзменитьУслугу |
| ВыбратьЗаказ | Обрати замовлення | ВыбратьЗаказ |
| Настройки | Налаштування | Настройки |
| КомандаДашборд | Дашборд | КомандаДашборд |
| УказатьЯчейку1 | Указать ячейку1 | УказатьЯчейку |
| УказатьЯчейку2 | Указать ячейку1 | УказатьЯчейку |
| УказатьЯчейку3 | Указать ячейку1 | УказатьЯчейку |
| Оплатить1 | Сплатити | Оплатить |
| Оплатить2 | Сплатити | Оплатить |
| Оплатить3 | Сплатити | Оплатить |

## Event handlers

| Element | Event | Handler |
| --- | --- | --- |
| (form) | NotificationProcessing | ОбработкаОповещения |
| (form) | OnOpen | ПриОткрытии |
| (form) | BeforeClose | ПередЗакрытием |
| (form) | OnCreateAtServer | ПриСозданииНаСервере |


---

